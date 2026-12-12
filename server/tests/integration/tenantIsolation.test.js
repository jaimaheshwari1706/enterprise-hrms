const mongoose = require('mongoose');
const { connectTestDB, disconnectTestDB, clearTestDB } = require('../setup');
const { Tenant, Department, Designation, Employee } = require('../../src/models');
const { runWithTenant, setTestTenantId } = require('../../src/utils/tenantScope');
const tenantBulkWrite = require('../../src/utils/tenantBulkWrite');

let tenantA;
let tenantB;

beforeAll(async () => {
  await connectTestDB();
});

afterAll(async () => {
  await disconnectTestDB();
});

afterEach(async () => {
  await clearTestDB();
});

beforeEach(async () => {
  tenantA = await Tenant.findOne({ isDefault: true });
  // Multi-tenant behavior is exercised in tests only. Insert the second
  // fixture through the raw collection because the production Tenant model
  // intentionally refuses a second tenant while SINGLE_TENANT_MODE is on.
  tenantB = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Second Test Organization',
    slug: 'second-test-organization',
    type: 'CORPORATE',
    status: 'ACTIVE',
    products: ['HRMS'],
    isDefault: false,
  };
  await Tenant.collection.insertOne(tenantB);
});

describe('tenant data isolation plugin', () => {
  it('automatically assigns tenantId on create and isolates find/count/aggregate', async () => {
    const departmentA = await runWithTenant(tenantA._id, async () => await Department.create({ name: 'Engineering A', code: 'ENG' }));
    const departmentB = await runWithTenant(tenantB._id, async () => await Department.create({ name: 'Engineering B', code: 'ENG' }));

    expect(String(departmentA.tenantId)).toBe(String(tenantA._id));
    expect(String(departmentB.tenantId)).toBe(String(tenantB._id));

    const rowsA = await runWithTenant(tenantA._id, async () => await Department.find().lean());
    const rowsB = await runWithTenant(tenantB._id, async () => await Department.find().lean());
    expect(rowsA.map((row) => String(row._id))).toEqual([String(departmentA._id)]);
    expect(rowsB.map((row) => String(row._id))).toEqual([String(departmentB._id)]);

    const countA = await runWithTenant(tenantA._id, async () => await Department.countDocuments({}));
    const aggregateB = await runWithTenant(tenantB._id, async () => await Department.aggregate([{ $group: { _id: null, count: { $sum: 1 } } }]));
    expect(countA).toBe(1);
    expect(aggregateB[0].count).toBe(1);
  });

  it('scopes ID lookups and prevents cross-tenant updates and deletes', async () => {
    const departmentA = await runWithTenant(tenantA._id, async () => await Department.create({ name: 'A Department', code: 'A' }));
    const departmentB = await runWithTenant(tenantB._id, async () => await Department.create({ name: 'B Department', code: 'B' }));

    const hidden = await runWithTenant(tenantA._id, async () => await Department.findById(departmentB._id));
    expect(hidden).toBeNull();

    const update = await runWithTenant(tenantA._id, async () => await Department.updateOne({ _id: departmentB._id }, { $set: { name: 'Hacked' } }));
    expect(update.matchedCount).toBe(0);

    const deletion = await runWithTenant(tenantA._id, async () => await Department.deleteOne({ _id: departmentB._id }));
    expect(deletion.deletedCount).toBe(0);
    const stillThere = await runWithTenant(tenantB._id, async () => await Department.findById(departmentB._id));
    expect(stillThere.name).toBe('B Department');
    expect(departmentA).toBeTruthy();
  });

  it('rejects tenantId mutation and mismatched tenant assignment', async () => {
    await expect(runWithTenant(tenantA._id, async () => await Department.create({
      name: 'Invalid',
      code: 'BAD',
      tenantId: tenantB._id,
    }))).rejects.toThrow(/does not match the active tenant context/);

    const departmentA = await runWithTenant(tenantA._id, async () => await Department.create({ name: 'Safe', code: 'SAFE' }));
    await expect(runWithTenant(tenantA._id, async () => await Department.updateOne(
      { _id: departmentA._id },
      { $set: { tenantId: tenantB._id } }
    ))).rejects.toThrow(/tenantId is immutable/);
  });

  it('scopes populated references and aggregation lookups to the same tenant', async () => {
    const departmentB = await runWithTenant(tenantB._id, async () => await Department.create({ name: 'Private B', code: 'PRIVATE' }));
    const designationB = await runWithTenant(tenantB._id, async () => await Designation.create({ name: 'B Designation', code: 'BD', department: departmentB._id }));

    const employeeA = await runWithTenant(tenantA._id, async () => await Employee.create({
      employeeId: 'EMP-A-1',
      firstName: 'Tenant',
      lastName: 'A',
      email: 'tenant-a@test.com',
      joiningDate: new Date('2024-01-01'),
      department: departmentB._id,
      designation: designationB._id,
    }));

    const populated = await runWithTenant(tenantA._id, async () => await Employee.findById(employeeA._id).populate('department designation'));
    expect(populated).toBeTruthy();
    expect(populated.department).toBeNull();
    expect(populated.designation).toBeNull();

    const aggregated = await runWithTenant(tenantA._id, async () => await Employee.aggregate([
      { $lookup: { from: 'departments', localField: 'department', foreignField: '_id', as: 'departmentDocs' } },
    ]));
    expect(aggregated).toHaveLength(1);
    expect(aggregated[0].departmentDocs).toHaveLength(0);
  });

  it('scopes normal Mongoose upserts and writes tenantId into the inserted document', async () => {
    const result = await runWithTenant(tenantA._id, async () => Department.updateOne(
      { code: 'QUERY-UPSERT' },
      { $set: { name: 'Query Upsert Department', code: 'QUERY-UPSERT' } },
      { upsert: true }
    ));
    expect(result.upsertedCount).toBe(1);
    const document = await runWithTenant(tenantA._id, async () => Department.findOne({ code: 'QUERY-UPSERT' }).lean());
    expect(document).toBeTruthy();
    expect(String(document.tenantId)).toBe(String(tenantA._id));
  });

  it('applies tenant scope to insertMany and tenant-aware unique indexes allow same keys across tenants', async () => {
    const createdA = await runWithTenant(tenantA._id, async () => await Department.insertMany([
      { name: 'Shared A', code: 'SHARED' },
    ]));
    const createdB = await runWithTenant(tenantB._id, async () => await Department.insertMany([
      { name: 'Shared B', code: 'SHARED' },
    ]));

    expect(String(createdA[0].tenantId)).toBe(String(tenantA._id));
    expect(String(createdB[0].tenantId)).toBe(String(tenantB._id));
    expect(await Department.collection.countDocuments({ code: 'SHARED' })).toBe(2);
  });


  it('tenant-scopes bulk writes and prevents cross-tenant upserts', async () => {
    const created = await runWithTenant(tenantB._id, async () => tenantBulkWrite(Department, [{
      updateOne: {
        filter: { code: 'BULK' },
        update: { $set: { name: 'Tenant B Bulk Department', code: 'BULK' } },
        upsert: true,
      },
    }]));
    expect(created.upsertedCount).toBe(1);

    const departmentB = await runWithTenant(tenantB._id, async () => Department.findOne({ code: 'BULK' }).lean());
    expect(String(departmentB.tenantId)).toBe(String(tenantB._id));

    await runWithTenant(tenantA._id, async () => tenantBulkWrite(Department, [{
      updateOne: {
        filter: { _id: departmentB._id },
        update: { $set: { name: 'Cross Tenant Write' } },
      },
    }]));

    const unchanged = await runWithTenant(tenantB._id, async () => Department.findById(departmentB._id).lean());
    expect(unchanged.name).toBe('Tenant B Bulk Department');
  });

  it('fails closed when a production query has no tenant context', async () => {
    const previousEnvironment = process.env.NODE_ENV;
    setTestTenantId(null);
    process.env.NODE_ENV = 'production';
    try {
      await expect(Department.findOne({ code: 'ENG' }).exec()).rejects.toThrow(/Tenant context is required/);
    } finally {
      process.env.NODE_ENV = previousEnvironment;
    }
  });

  it('refuses to save a legacy unscoped business document after tenant scoping is enabled', async () => {
    const raw = await Department.collection.insertOne({ name: 'Legacy', code: 'LEGACY' });
    const legacy = Department.hydrate({ _id: raw.insertedId, name: 'Legacy', code: 'LEGACY' });
    legacy.name = 'Attempted Legacy Update';
    await expect(runWithTenant(tenantA._id, async () => legacy.save()))
      .rejects.toThrow(/existing document has no tenantId/);
  });

  it('refuses to delete a legacy unscoped hydrated document after tenant scoping is enabled', async () => {
    const raw = await Department.collection.insertOne({ name: 'Legacy Delete', code: 'LEGACY-DELETE' });
    const legacy = Department.hydrate({ _id: raw.insertedId, name: 'Legacy Delete', code: 'LEGACY-DELETE' });

    await expect(runWithTenant(tenantA._id, async () => legacy.deleteOne()))
      .rejects.toThrow(/document has no tenantId/);

    const stillThere = await Department.collection.findOne({ _id: raw.insertedId });
    expect(stillThere).toBeTruthy();
  });

  it('does not allow a document loaded from another tenant context to be saved', async () => {
    const departmentA = await runWithTenant(tenantA._id, async () => Department.create({ name: 'A Safe', code: 'A-SAFE' }));
    await runWithTenant(tenantB._id, async () => {
      departmentA.name = 'Attempted Cross Tenant Save';
      await expect(departmentA.save()).rejects.toThrow(/different tenant/);
    });
  });


  it('adds tenantId to replacement upserts without mixing replacement and update operators', async () => {
    const result = await runWithTenant(tenantA._id, async () => Department.replaceOne(
      { code: 'REPLACE-A' },
      { name: 'Replacement A', code: 'REPLACE-A' },
      { upsert: true }
    ));
    expect(result.upsertedCount).toBe(1);

    const created = await runWithTenant(tenantA._id, async () => Department.findOne({ code: 'REPLACE-A' }).lean());
    expect(created.name).toBe('Replacement A');
    expect(String(created.tenantId)).toBe(String(tenantA._id));

    const replaced = await runWithTenant(tenantA._id, async () => Department.findOneAndReplace(
      { code: 'REPLACE-A' },
      { name: 'Replacement A Updated', code: 'REPLACE-A' },
      { new: true }
    ));
    expect(replaced.name).toBe('Replacement A Updated');
    expect(String(replaced.tenantId)).toBe(String(tenantA._id));

    await expect(runWithTenant(tenantA._id, async () => Department.replaceOne(
      { code: 'CROSS-TENANT-REPLACE' },
      { name: 'Invalid replacement', code: 'CROSS-TENANT-REPLACE', tenantId: tenantB._id },
      { upsert: true }
    ))).rejects.toThrow(/does not match the active tenant context/);
  });

  it('rejects search-only and nested write aggregation stages that cannot be safely tenant-scoped', async () => {
    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $searchMeta: { index: 'employees', text: { query: 'private', path: 'firstName' } } },
    ]))).rejects.toThrow(/explicit tenant-aware search filter/);

    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $facet: { unsafe: [{ $out: 'exportedEmployees' }] } },
    ]))).rejects.toThrow(/Write aggregation stages are not allowed/);

    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $lookup: { from: 'departments', pipeline: [{ $searchMeta: { index: 'departments' } }], as: 'unsafe' } },
    ]))).rejects.toThrow(/explicit tenant-aware search pipeline/);
  });


  it('rejects aggregation lookups and unions into global/unscoped collections', async () => {
    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'users' } },
    ]))).rejects.toThrow(/global\/unscoped collection/);

    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $unionWith: 'users' },
    ]))).rejects.toThrow(/global\/unscoped collection/);

    await expect(runWithTenant(tenantA._id, async () => Employee.aggregate([
      { $graphLookup: { from: 'users', startWith: '$user', connectFromField: '_id', connectToField: '_id', as: 'users' } },
    ]))).rejects.toThrow(/global\/unscoped collection/);
  });

  it('scopes lookup and union pipelines for tenant-owned collections', async () => {
    const lookup = Employee.aggregate([
      { $lookup: { from: 'departments', pipeline: [{ $match: { code: 'ENG' } }], as: 'departments' } },
    ]);
    await runWithTenant(tenantA._id, async () => lookup.exec());
    const lookupStage = lookup.pipeline().find((stage) => stage.$lookup).$lookup;
    expect(lookupStage.pipeline[0].$match.tenantId.toString()).toBe(tenantA._id.toString());

    const union = Employee.aggregate([
      { $unionWith: { coll: 'departments', pipeline: [{ $match: { code: 'ENG' } }] } },
    ]);
    await runWithTenant(tenantA._id, async () => union.exec());
    const unionStage = union.pipeline().find((stage) => stage.$unionWith).$unionWith;
    expect(unionStage.pipeline[0].$match.tenantId.toString()).toBe(tenantA._id.toString());
  });

  it('prevents estimatedDocumentCount because it cannot enforce tenant scope', async () => {
    await runWithTenant(tenantA._id, async () => await Department.create({ name: 'A', code: 'A' }));
    await expect(runWithTenant(tenantA._id, async () => await Department.estimatedDocumentCount())).rejects.toThrow(/not tenant-safe/);
  });
});
