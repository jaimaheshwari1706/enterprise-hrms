const mongoose = require('mongoose');
require('dotenv').config();

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  const Employee = mongoose.model('Employee', new mongoose.Schema({
    employeeId: String,
    firstName: String,
    lastName: String,
    email: String,
    status: String,
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
    designation: { type: mongoose.Schema.Types.ObjectId, ref: 'Designation' }
  }));
  const emps = await Employee.find().populate('department').populate('designation');
  console.log('Count:', emps.length);
  emps.forEach(e => {
    console.log(`${e.employeeId}: ${e.firstName} ${e.lastName} | Dept: ${e.department?.name} | Desig: ${e.designation?.name} | Email: ${e.email}`);
  });
  process.exit(0);
}

run().catch(e => {
  console.error(e);
  process.exit(1);
});
