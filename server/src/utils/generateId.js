const { Employee, Counter } = require('../models');

const VVV_COUNTER = 'employeeCode_vvv';
const VVV_RE = /^vvv0?(\d+)$/i;

async function currentMaxVvvNumber() {
  const docs = await Employee.find({ employeeId: VVV_RE }, { employeeId: 1 }).lean();
  let max = 1088;
  for (const d of docs) {
    const match = d.employeeId?.match(VVV_RE);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > max) max = num;
    }
  }
  return max;
}

async function peekNextEmployeeCode() {
  const maxInDb = await currentMaxVvvNumber();
  const counterDoc = await Counter.findById(VVV_COUNTER).lean();
  const currentSeq = Math.max(maxInDb, counterDoc?.seq || 1088);
  return `vvv0${currentSeq + 1}`;
}

async function getNextUniqueEmployeeCode() {
  const maxInDb = await currentMaxVvvNumber();
  const existing = await Counter.findById(VVV_COUNTER).lean();
  const initialSeq = Math.max(maxInDb, existing?.seq || 1088);

  if (!existing || existing.seq < initialSeq) {
    await Counter.updateOne({ _id: VVV_COUNTER }, { $set: { seq: initialSeq } }, { upsert: true });
  }

  const counter = await Counter.findOneAndUpdate(
    { _id: VVV_COUNTER },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  let code = `vvv0${counter.seq}`;
  // Ensure uniqueness
  while (await Employee.exists({ employeeId: code })) {
    const next = await Counter.findOneAndUpdate({ _id: VVV_COUNTER }, { $inc: { seq: 1 } }, { new: true });
    code = `vvv0${next.seq}`;
  }

  return code;
}

// Legacy alias for compatibility
const generateEmployeeId = getNextUniqueEmployeeCode;

module.exports = {
  generateEmployeeId,
  getNextUniqueEmployeeCode,
  peekNextEmployeeCode,
};
