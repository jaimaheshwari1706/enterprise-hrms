const mongoose = require('mongoose');
require('dotenv').config({ path: './.env' });

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB');

  const Department = mongoose.model('Department', new mongoose.Schema({
    name: String,
    code: String,
    description: String,
    status: String
  }));

  const Designation = mongoose.model('Designation', new mongoose.Schema({
    name: String,
    code: String,
    department: mongoose.Schema.Types.ObjectId,
    status: String
  }));

  // 1. Ensure Trial Department exists
  let trialDept = await Department.findOne({ name: 'Trial Department' });
  if (!trialDept) {
    trialDept = await Department.create({
      name: 'Trial Department',
      code: 'TRL',
      description: 'Default trial department',
      status: 'active'
    });
    console.log('Created Trial Department:', trialDept._id);
  } else {
    console.log('Found Trial Department:', trialDept._id);
  }

  // 2. Ensure Trial Designation exists
  let trialDesig = await Designation.findOne({ name: 'Trial Designation', department: trialDept._id });
  if (!trialDesig) {
    trialDesig = await Designation.create({
      name: 'Trial Designation',
      code: 'TRLDES',
      department: trialDept._id,
      status: 'active'
    });
    console.log('Created Trial Designation:', trialDesig._id);
  } else {
    console.log('Found Trial Designation:', trialDesig._id);
  }

  // 3. Remove demo employees (as user requested: "remove all on job data when i add than show on a on job datatable list")
  // Keep admin@hrms.local user intact!
  const empCol = mongoose.connection.collection('employees');
  const userCol = mongoose.connection.collection('users');
  const attendCol = mongoose.connection.collection('attendances');
  const leaveCol = mongoose.connection.collection('leaverequests');
  const payrollCol = mongoose.connection.collection('payrolls');

  const deletedEmps = await empCol.deleteMany({});
  console.log('Deleted employees count:', deletedEmps.deletedCount);

  // Delete all users except admin@hrms.local
  const deletedUsers = await userCol.deleteMany({ email: { $ne: 'admin@hrms.local' } });
  console.log('Deleted demo users count:', deletedUsers.deletedCount);

  // Clean demo attendance, leaves, payroll so stats are clean
  await attendCol.deleteMany({});
  await leaveCol.deleteMany({});
  await payrollCol.deleteMany({});
  console.log('Cleaned attendance, leaves, payroll');

  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
