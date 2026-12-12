const {
  AcademicYear, Student, Faculty, Enrollment, EducationFeeInvoice, EducationFeePayment,
  EducationAttendanceSession, EducationAttendanceRecord, EducationExam, EducationExamResult,
  EducationTransportRoute, EducationTransportAssignment, EducationLibraryBook, EducationLibraryLoan,
  EducationHostelRoom, EducationHostelAllocation,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/apiResponse');
const mongoose = require('mongoose');

const getEducationAnalytics = asyncHandler(async (req, res) => {
  let academicYear = null;
  if (req.query.academicYear) {
    if (!mongoose.Types.ObjectId.isValid(req.query.academicYear)) throw new ApiError(422, 'Academic year is invalid');
    academicYear = await AcademicYear.findById(req.query.academicYear).lean();
    if (!academicYear) throw new ApiError(404, 'Academic year not found');
  } else {
    academicYear = await AcademicYear.findOne({ status: 'CURRENT' }).lean();
  }
  const yearFilter = academicYear ? { academicYear: academicYear._id } : {};
  const dateNow = new Date();
  const monthStart = new Date(Date.UTC(dateNow.getUTCFullYear(), dateNow.getUTCMonth() - 5, 1));
  const attendanceStart = new Date(Date.UTC(dateNow.getUTCFullYear(), dateNow.getUTCMonth(), dateNow.getUTCDate() - 13));

  const [
    activeStudents, activeFaculty, currentEnrollments, enrollmentDistribution,
    invoiceAgg, recentPayments, publishedSessions, publishedExamCount, examResultsAgg,
    activeRoutes, activeTransportAssignments, libraryInventory, activeLibraryLoans,
    hostelRooms, activeHostelAllocations,
  ] = await Promise.all([
    Student.countDocuments({ status: 'ACTIVE' }),
    Faculty.countDocuments({ status: 'ACTIVE' }),
    academicYear ? Enrollment.countDocuments({ ...yearFilter, status: 'ENROLLED' }) : Enrollment.countDocuments({ status: 'ENROLLED' }),
    Enrollment.aggregate([
      { $match: { ...yearFilter, status: 'ENROLLED' } },
      { $group: { _id: '$level', students: { $sum: 1 } } },
      { $sort: { students: -1 } },
    ]),
    EducationFeeInvoice.aggregate([
      { $match: { ...yearFilter, status: { $ne: 'VOID' } } },
      { $group: { _id: null, invoices: { $sum: 1 }, billed: { $sum: '$totalAmount' }, collected: { $sum: '$paidAmount' } } },
    ]),
    EducationFeePayment.aggregate([
      { $match: { receivedAt: { $gte: monthStart, $lte: dateNow } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$receivedAt', timezone: 'UTC' } }, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    EducationAttendanceSession.find({ ...yearFilter, status: 'PUBLISHED', sessionDate: { $gte: attendanceStart, $lte: dateNow } }).select('_id sessionDate').sort({ sessionDate: 1 }).lean(),
    EducationExam.countDocuments({ ...yearFilter, status: 'PUBLISHED' }),
    EducationExamResult.aggregate([
      { $lookup: { from: 'educationexams', localField: 'exam', foreignField: '_id', as: 'exam' } },
      { $unwind: '$exam' },
      { $match: { 'exam.status': 'PUBLISHED', ...(academicYear ? { 'exam.academicYear': academicYear._id } : {}) } },
      { $group: { _id: null, resultCount: { $sum: 1 }, possibleMarks: { $sum: '$exam.totalMarks' }, obtainedMarks: { $sum: '$marksObtained' } } },
    ]),
    EducationTransportRoute.countDocuments({ status: 'ACTIVE' }),
    EducationTransportAssignment.countDocuments({ status: 'ACTIVE' }),
    EducationLibraryBook.aggregate([{ $match: { status: 'ACTIVE' } }, { $group: { _id: null, titles: { $sum: 1 }, copies: { $sum: '$totalCopies' }, available: { $sum: '$availableCopies' } } }]),
    EducationLibraryLoan.countDocuments({ status: 'ISSUED' }),
    EducationHostelRoom.aggregate([{ $match: { status: 'ACTIVE' } }, { $group: { _id: null, rooms: { $sum: 1 }, capacity: { $sum: '$capacity' } } }]),
    EducationHostelAllocation.countDocuments({ status: 'ACTIVE' }),
  ]);

  const sessionIds = publishedSessions.map((row) => row._id);
  const attendanceRows = sessionIds.length ? await EducationAttendanceRecord.aggregate([
    { $match: { session: { $in: sessionIds } } },
    { $group: {
      _id: '$session',
      total: { $sum: { $cond: [{ $in: ['$status', ['EXCUSED', 'MEDICAL']] }, 0, 1] } },
      attended: { $sum: { $cond: [{ $in: ['$status', ['PRESENT', 'LATE', 'ON_DUTY']] }, 1, 0] } },
    } },
  ]) : [];
  const attendanceBySession = new Map(attendanceRows.map((row) => [String(row._id), row]));
  const attendanceTrend = publishedSessions.map((session) => {
    const row = attendanceBySession.get(String(session._id)) || { total: 0, attended: 0 };
    return {
      date: new Date(session.sessionDate).toISOString().slice(0, 10),
      attended: row.attended,
      eligible: row.total,
      percentage: row.total ? Math.round((row.attended / row.total) * 1000) / 10 : null,
    };
  });
  const attendanceTotal = attendanceRows.reduce((sum, row) => sum + row.total, 0);
  const attendanceAttended = attendanceRows.reduce((sum, row) => sum + row.attended, 0);

  const examSummary = examResultsAgg[0] || { resultCount: 0, possibleMarks: 0, obtainedMarks: 0 };
  const resultPossible = examSummary.possibleMarks;
  const invoice = invoiceAgg[0] || { invoices: 0, billed: 0, collected: 0 };
  const hostel = hostelRooms[0] || { rooms: 0, capacity: 0 };
  const library = libraryInventory[0] || { titles: 0, copies: 0, available: 0 };
  const billed = Math.round(invoice.billed * 100) / 100;
  const collected = Math.round(invoice.collected * 100) / 100;

  return ok(res, {
    message: 'Education institution analytics',
    data: {
      academicYear: academicYear ? { id: academicYear._id, name: academicYear.name, code: academicYear.code } : null,
      overview: {
        activeStudents, activeFaculty, enrolledStudents: currentEnrollments,
        publishedExams: publishedExamCount,
        attendancePercentage: attendanceTotal ? Math.round((attendanceAttended / attendanceTotal) * 1000) / 10 : null,
      },
      enrollmentDistribution,
      fees: {
        invoiceCount: invoice.invoices,
        billedAmount: billed,
        collectedAmount: collected,
        outstandingAmount: Math.round((billed - collected) * 100) / 100,
        collectionPercentage: billed ? Math.round((collected / billed) * 1000) / 10 : 0,
        paymentTrend: recentPayments.map((row) => ({ month: row._id, amount: Math.round(row.amount * 100) / 100, payments: row.count })),
      },
      attendance: {
        publishedSessions: publishedSessions.length,
        eligibleRecords: attendanceTotal,
        attendedRecords: attendanceAttended,
        trend: attendanceTrend,
      },
      examinations: {
        publishedExams: publishedExamCount,
        resultCount: examSummary.resultCount,
        averagePercentage: resultPossible ? Math.round((examSummary.obtainedMarks / resultPossible) * 1000) / 10 : null,
      },
      facilities: {
        transport: { activeRoutes, activeAssignments: activeTransportAssignments },
        library: { titles: library.titles, totalCopies: library.copies, availableCopies: library.available, issuedLoans: activeLibraryLoans },
        hostel: { activeRooms: hostel.rooms, capacity: hostel.capacity, occupiedBeds: activeHostelAllocations, availableBeds: Math.max(0, hostel.capacity - activeHostelAllocations) },
      },
      generatedAt: new Date().toISOString(),
    },
  });
});

module.exports = { getEducationAnalytics };
