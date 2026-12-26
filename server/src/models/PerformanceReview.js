const mongoose = require('mongoose');

const goalSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    assignedDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    target: { type: String, default: '' },
    achievement: { type: String, default: '' },
    completionPercent: { type: Number, default: 0, min: 0, max: 100 },
    status: {
      type: String,
      enum: ['Not Started', 'In Progress', 'Completed', 'On Hold'],
      default: 'In Progress',
    },
  },
  { _id: true }
);

const feedbackSchema = new mongoose.Schema(
  {
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    reviewerName: { type: String, default: '' },
    reviewerRole: { type: String, default: '' },
    reviewPeriod: { type: String, default: '' },
    rating: { type: Number, default: null },
    feedback: { type: String, default: '' },
    strengths: { type: String, default: '' },
    areasOfImprovement: { type: String, default: '' },
    reviewDate: { type: Date, default: Date.now },
  },
  { _id: true }
);

const performanceReviewSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    reviewCycle: { type: String, required: true, trim: true },
    overallRating: { type: Number, default: null },
    overallScore: { type: Number, default: null },
    achievements: { type: String, default: '' },
    strengths: { type: String, default: '' },
    areasOfImprovement: { type: String, default: '' },
    goals: [goalSchema],
    feedbacks: [feedbackSchema],
    isCurrent: { type: Boolean, default: true },
  },
  { timestamps: true }
);

performanceReviewSchema.index({ employee: 1, isCurrent: -1, createdAt: -1 });

module.exports = mongoose.model('PerformanceReview', performanceReviewSchema);
