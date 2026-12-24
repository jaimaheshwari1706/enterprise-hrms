const { Shift } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');

// Koi active shift na ho tabhi chalta hai
const getTrialShift = () =>
  Shift.findOneAndUpdate(
    { code: 'TRL_SHIFT' },
    {
      $set: { status: 'active' },
      $setOnInsert: { name: 'Trial Shift', startTime: '09:00 AM', endTime: '06:00 PM', isDefault: true },
    },
    { upsert: true, new: true }
  ).lean();

// GET /api/getallshift
const getAllShift = asyncHandler(async (req, res) => {
  let shifts = await Shift.find({ status: 'active' })
    .sort({ isDefault: -1, createdAt: 1 })
    .select('name')
    .lean();

  if (!shifts.length) shifts = [await getTrialShift()];

  const data = shifts.map((s) => ({ id: s._id, name: s.name }));

  return ok(res, { message: `${data.length} record found`, data });
});

// GET /api/shifts
const listShifts = asyncHandler(async (req, res) => {
  const shifts = await Shift.find().sort({ isDefault: -1, createdAt: 1 }).lean();
  return ok(res, { message: 'Shifts fetched', data: shifts });
});

module.exports = { getAllShift, listShifts };