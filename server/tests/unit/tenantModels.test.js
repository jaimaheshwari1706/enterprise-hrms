const mongoose = require('mongoose');
const { Tenant, TenantMembership } = require('../../src/models');
const {
  slugify,
  mapRole,
  buildMembershipOp,
  defaultTenantFields,
  describeTenantProblems,
  describeIndexMismatch,
  REQUIRED_INDEXES,
} = require('../../src/migrations/migrateDefaultTenant');

// These tests need no database: they exercise schema validation
// (validateSync), declared index definitions and pure helpers.

const oid = () => new mongoose.Types.ObjectId();

function indexNamed(model, name) {
  const found = model.schema.indexes().find(([, options]) => options.name === name);
  return found ? { fields: found[0], options: found[1] } : null;
}

describe('Tenant schema', () => {
  it('accepts a minimal tenant and applies safe defaults', () => {
    const t = new Tenant({ name: 'Acme Pvt Ltd', slug: 'acme' });
    expect(t.validateSync()).toBeUndefined();
    expect(t.status).toBe('PROVISIONING'); // never ACTIVE by accident
    expect(t.type).toBe('CORPORATE');
    expect(t.products.toObject()).toEqual(['HRMS']);
    expect(t.isDefault).toBe(false);
    expect(t.externalOrgId).toBeUndefined(); // unset, not null: partial unique index must skip it
  });

  it.each([
    ['uppercase+space', 'Acme Corp'],
    ['underscore', 'acme_corp'],
    ['double hyphen', 'acme--corp'],
    ['leading hyphen', '-acme'],
    ['trailing hyphen', 'acme-'],
    ['empty', ''],
  ])('rejects an invalid slug (%s)', (_label, slug) => {
    const err = new Tenant({ name: 'Acme', slug }).validateSync();
    expect(err?.errors?.slug).toBeDefined();
  });

  it('accepts hyphenated lower-case slugs with digits', () => {
    expect(new Tenant({ name: 'ABC School', slug: 'abc-school-2' }).validateSync()).toBeUndefined();
  });

  it('rejects a name that is missing or too short', () => {
    expect(new Tenant({ slug: 'a' }).validateSync().errors.name).toBeDefined();
    expect(new Tenant({ name: 'A', slug: 'a' }).validateSync().errors.name).toBeDefined();
  });

  it('rejects unknown type, status and product values', () => {
    const err = new Tenant({ name: 'Acme', slug: 'acme', type: 'HOSPITAL', status: 'DELETED', products: ['PAYROLL'] }).validateSync();
    expect(err.errors.type).toBeDefined();
    expect(err.errors.status).toBeDefined();
    expect(Object.keys(err.errors).some((k) => k.startsWith('products'))).toBe(true);
  });

  it('rejects an empty or repeating product list', () => {
    expect(new Tenant({ name: 'Acme', slug: 'acme', products: [] }).validateSync().errors.products).toBeDefined();
    expect(new Tenant({ name: 'Acme', slug: 'acme', products: ['HRMS', 'HRMS'] }).validateSync().errors.products).toBeDefined();
  });

  it('declares the unique and partial unique indexes', () => {
    expect(indexNamed(Tenant, 'tenant_slug_unique').options.unique).toBe(true);
    const external = indexNamed(Tenant, 'tenant_externalOrgId_unique');
    expect(external.options.unique).toBe(true);
    expect(external.options.partialFilterExpression).toEqual({ externalOrgId: { $type: 'string' } });
    const single = indexNamed(Tenant, 'tenant_single_default');
    expect(single.options.unique).toBe(true);
    expect(single.options.partialFilterExpression).toEqual({ isDefault: true });
  });

  it('blocks a second tenant while in single-tenant mode', () => {
    expect(Tenant.shouldBlockNewTenant(0)).toBe(false);
    expect(Tenant.shouldBlockNewTenant(1)).toBe(true);
    expect(Tenant.shouldBlockNewTenant(5)).toBe(true);
  });
});

describe('TenantMembership schema', () => {
  const valid = () => ({ user: oid(), tenant: oid(), role: 'HR_ADMIN', source: 'ADMIN' });

  it('accepts a valid membership and defaults to ACTIVE with no employee', () => {
    const m = new TenantMembership(valid());
    expect(m.validateSync()).toBeUndefined();
    expect(m.status).toBe('ACTIVE');
    expect(m.employee).toBeNull();
  });

  it('keeps HRMS roles and adds institution-scoped Education roles without a platform role', () => {
    expect(TenantMembership.ROLES).toEqual([
      'SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE',
      'INSTITUTION_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'CLASS_TEACHER', 'ATTENDANCE_OPERATOR', 'STUDENT', 'PARENT',
    ]);
    const err = new TenantMembership({ ...valid(), role: 'PLATFORM_SUPER_ADMIN' }).validateSync();
    expect(err.errors.role).toBeDefined();
  });

  it('never defaults the role: forgetting it must fail, not grant access', () => {
    const { role, ...rest } = valid(); // eslint-disable-line no-unused-vars
    expect(new TenantMembership(rest).validateSync().errors.role).toBeDefined();
  });

  it('requires user, tenant and source', () => {
    const err = new TenantMembership({ role: 'EMPLOYEE' }).validateSync();
    expect(err.errors.user).toBeDefined();
    expect(err.errors.tenant).toBeDefined();
    expect(err.errors.source).toBeDefined();
  });

  it('rejects unknown status and source', () => {
    const err = new TenantMembership({ ...valid(), status: 'BANNED', source: 'IMPORT' }).validateSync();
    expect(err.errors.status).toBeDefined();
    expect(err.errors.source).toBeDefined();
  });

  it('declares the unique (user, tenant) and partial (tenant, employee) indexes', () => {
    const pair = indexNamed(TenantMembership, 'membership_user_tenant_unique');
    expect(pair.fields).toEqual({ user: 1, tenant: 1 });
    expect(pair.options.unique).toBe(true);
    const emp = indexNamed(TenantMembership, 'membership_tenant_employee_unique');
    expect(emp.fields).toEqual({ tenant: 1, employee: 1 });
    expect(emp.options.unique).toBe(true);
    expect(emp.options.partialFilterExpression).toEqual({ employee: { $type: 'objectId' } });
    expect(indexNamed(TenantMembership, 'membership_tenant_role_status').fields).toEqual({ tenant: 1, role: 1, status: 1 });
    const faculty = indexNamed(TenantMembership, 'membership_tenant_faculty_unique');
    expect(faculty.fields).toEqual({ tenant: 1, faculty: 1 });
    expect(faculty.options.partialFilterExpression).toEqual({ faculty: { $type: 'objectId' } });
    const student = indexNamed(TenantMembership, 'membership_tenant_student_unique');
    expect(student.fields).toEqual({ tenant: 1, student: 1 });
    expect(student.options.partialFilterExpression).toEqual({ student: { $type: 'objectId' } });
  });
});

describe('migration helpers', () => {
  it('slugify produces URL-safe slugs', () => {
    expect(slugify('Acme Pvt. Ltd.')).toBe('acme-pvt-ltd');
    expect(slugify('  Café   Déjà Vu  ')).toBe('cafe-deja-vu');
    expect(slugify('***')).toBe('');
    expect(slugify('x'.repeat(100)).length).toBe(60);
    expect(slugify(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59)); // no trailing hyphen after truncation
    expect(Tenant.SLUG_RE.test(slugify('Ubitech Solutions Pvt. Ltd.'))).toBe(true);
  });

  it('mapRole is identity for existing roles and null for anything else', () => {
    for (const r of ['SUPER_ADMIN', 'HR_ADMIN', 'MANAGER', 'EMPLOYEE']) expect(mapRole(r)).toBe(r);
    expect(mapRole('PLATFORM_SUPER_ADMIN')).toBeNull();
    expect(mapRole('admin')).toBeNull();
    expect(mapRole(undefined)).toBeNull();
    expect(mapRole(null)).toBeNull();
  });

  it('buildMembershipOp inserts only, never updates an existing membership', () => {
    const user = { _id: oid(), role: 'MANAGER', employee: oid(), createdAt: new Date('2025-01-02') };
    const tenantId = oid();
    const now = new Date('2026-11-06');
    const { updateOne } = buildMembershipOp(user, tenantId, now);

    expect(updateOne.filter).toEqual({ user: user._id, tenant: tenantId });
    expect(updateOne.upsert).toBe(true);
    expect(updateOne.timestamps).toBe(false);
    expect(Object.keys(updateOne.update)).toEqual(['$setOnInsert']); // no $set at all
    expect(updateOne.update.$setOnInsert).toMatchObject({
      role: 'MANAGER',
      employee: user.employee,
      status: 'ACTIVE',
      source: 'MIGRATION',
      joinedAt: user.createdAt,
      createdAt: now,
      updatedAt: now,
    });
  });

  it('buildMembershipOp stores null when a user has no employee', () => {
    const { updateOne } = buildMembershipOp({ _id: oid(), role: 'SUPER_ADMIN' }, oid());
    expect(updateOne.update.$setOnInsert.employee).toBeNull();
  });

  it('defaultTenantFields names the tenant after the organization, with safe fallbacks', () => {
    expect(defaultTenantFields({ name: 'Ubitech Solutions' })).toMatchObject({
      name: 'Ubitech Solutions',
      slug: 'ubitech-solutions',
      status: 'ACTIVE',
      isDefault: true,
      products: ['HRMS'],
      type: 'CORPORATE',
    });
    expect(defaultTenantFields(null)).toMatchObject({ name: 'Default Organization', slug: 'default-organization' });
    expect(defaultTenantFields({ name: 'X' }).name).toBe('Default Organization'); // too short for the schema
    expect(defaultTenantFields({ name: '***' }).slug).toBe('default'); // nothing slug-able left
    const fields = defaultTenantFields({ name: 'N'.repeat(200) });
    expect(new Tenant(fields).validateSync()).toBeUndefined(); // generated fields always pass the schema
  });
});

describe('existing tenant validation helper', () => {
  const good = { isDefault: true, status: 'ACTIVE', type: 'CORPORATE', products: ['HRMS'] };

  it('accepts an active corporate default tenant with HRMS', () => {
    expect(describeTenantProblems(good)).toEqual([]);
    expect(describeTenantProblems({ ...good, products: ['EDUCATION', 'HRMS'] })).toEqual([]);
  });

  it.each([
    [{ isDefault: false }, 'isDefault'],
    [{ status: 'PROVISIONING' }, 'status'],
    [{ status: 'SUSPENDED' }, 'status'],
    [{ status: 'EXPIRED' }, 'status'],
    [{ type: 'SCHOOL' }, 'type'],
    [{ type: 'COLLEGE' }, 'type'],
    [{ products: ['EDUCATION'] }, 'products'],
    [{ products: [] }, 'products'],
    [{ products: undefined }, 'products'],
  ])('reports a problem for %j', (override, mention) => {
    const problems = describeTenantProblems({ ...good, ...override });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(mention);
  });
});

describe('index specification comparison', () => {
  const spec = { key: { externalOrgId: 1 }, unique: true, partial: { externalOrgId: { $type: 'string' } } };
  const actual = { key: { externalOrgId: 1 }, unique: true, partialFilterExpression: { externalOrgId: { $type: 'string' } } };

  it('matches an identical definition', () => {
    expect(describeIndexMismatch(spec, actual)).toEqual([]);
  });

  it('reports MISSING when there is no index', () => {
    expect(describeIndexMismatch(spec, undefined)).toEqual(['MISSING']);
  });

  it('detects key, order, uniqueness and partial-filter differences', () => {
    expect(describeIndexMismatch(spec, { ...actual, key: { other: 1 } })[0]).toContain('key is');
    const compound = { key: { a: 1, b: 1 }, unique: false, partial: null };
    expect(describeIndexMismatch(compound, { key: { b: 1, a: 1 } })[0]).toContain('key is');
    expect(describeIndexMismatch(spec, { ...actual, unique: false })).toEqual(['unique is false, expected true']);
    expect(describeIndexMismatch(spec, { ...actual, partialFilterExpression: undefined })[0]).toContain('partialFilterExpression is null');
    expect(describeIndexMismatch({ ...spec, partial: null }, actual)[0]).toContain('partialFilterExpression');
  });

  it('treats a missing unique flag as non-unique', () => {
    expect(describeIndexMismatch({ key: { a: 1 }, unique: false, partial: null }, { key: { a: 1 } })).toEqual([]);
  });
});

describe('REQUIRED_INDEXES stays in sync with the schemas', () => {
  it.each(REQUIRED_INDEXES.map((spec) => [spec.name, spec]))('%s matches the index declared on the schema', (_name, spec) => {
    const declared = spec.model.schema.indexes().find(([, options]) => options.name === spec.name);
    expect(declared).toBeDefined();
    const [fields, options] = declared;
    expect(JSON.stringify(Object.entries(fields))).toBe(JSON.stringify(Object.entries(spec.key)));
    expect(Boolean(options.unique)).toBe(spec.unique);
    expect(options.partialFilterExpression ?? null).toEqual(spec.partial ?? null);
  });

  it('covers every named index the schemas declare', () => {
    for (const model of [Tenant, TenantMembership]) {
      const declared = model.schema.indexes().map(([, o]) => o.name).filter(Boolean);
      const required = REQUIRED_INDEXES.filter((s) => s.model === model).map((s) => s.name);
      expect(required.sort()).toEqual(declared.sort());
    }
  });
});

