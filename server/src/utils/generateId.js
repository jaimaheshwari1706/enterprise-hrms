const { Employee, Counter } = require('../models');
const { getTenantId } = require('./tenantScope');

const EMPLOYEE_COUNTER = 'employeeId';
const EMPLOYEE_ID_RE = /^EMP(\d+)$/;

async function currentMaxEmployeeNumber() {
  const docs = await Employee.find({ employeeId: EMPLOYEE_ID_RE }, { employeeId: 1 }).lean();
  return docs.reduce((max, d) => {
    const n = Number(d.employeeId.match(EMPLOYEE_ID_RE)?.[1] || 0);
    return n > max ? n : max;
  }, 0);
}

// Tenant-scoped and atomic: each organization has its own employee sequence.
async function generateEmployeeId() {
  const tenantId = getTenantId();
  if (!tenantId) throw new Error('Tenant context is required to generate an employee ID');

  const existing = await Counter.findOne({ tenantId, key: EMPLOYEE_COUNTER }).lean();
  if (!existing) {
    const seed = await currentMaxEmployeeNumber();
    try {
      await Counter.updateOne(
        { tenantId, key: EMPLOYEE_COUNTER },
        { $setOnInsert: { seq: seed } },
        { upsert: true }
      );
    } catch (err) {
      // Another request may win the first-insert race. The unique
      // (tenantId,key) index makes that harmless.
      if (err.code !== 11000) throw err;
    }
  }

  const counter = await Counter.findOneAndUpdate(
    { tenantId, key: EMPLOYEE_COUNTER },
    { $inc: { seq: 1 } },
    { new: true }
  );
  if (!counter) throw new Error('Unable to reserve an employee ID sequence');
  return `EMP${String(counter.seq).padStart(4, '0')}`;
}

module.exports = { generateEmployeeId };
