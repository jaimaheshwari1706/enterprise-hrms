// Flat employee object used by the API responses. Each value appears only once.

function toDateOnly(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getEmployeeStatusInfo(doc) {
    if (doc.status === 'inactive') {
        return { employeeStatus: 'Inactive', employeeStatusId: 0 };
    }
    const today = toDateOnly(new Date());
    const exit = toDateOnly(doc.exitDate);
    if (doc.status === 'notice' || (exit && exit >= today)) {
        return { employeeStatus: 'On Notice Period', employeeStatusId: 3 };
    }
    if (toDateOnly(doc.joiningDate) > today || toDateOnly(doc.confirmationDate) > today) {
        return { employeeStatus: 'On Probation', employeeStatusId: 4 };
    }
    return { employeeStatus: 'On Job', employeeStatusId: 5 };
}

// Works for both populated documents and plain ids.
const refId = (ref) => (ref ? String(ref._id || ref) : '');
const personName = (person) =>
    person?.firstName ? `${person.firstName} ${person.lastName || ''}`.trim() : '-';

function formatFlatEmployee(employee, { fullAccess = true, isHrUser = false } = {}) {
    const doc = typeof employee.toObject === 'function' ? employee.toObject() : employee;

    const base = {
        id: refId(doc._id),
        employeeCode: doc.employeeId || '',
        name: doc.displayName || `${doc.firstName || ''} ${doc.lastName || ''}`.trim(),
        firstName: doc.firstName || '',
        middleName: doc.middleName || '',
        lastName: doc.lastName || '',
        email: doc.email || '-',
        profileImageUrl: doc.profileImageUrl || '',
        status: doc.status,
        ...getEmployeeStatusInfo(doc),
        joiningDate: toDateOnly(doc.joiningDate),
        confirmationDate: toDateOnly(doc.confirmationDate),
        exitDate: toDateOnly(doc.exitDate),
        department: refId(doc.department),
        departmentName: doc.department?.name || '-',
        departmentCode: doc.department?.code || '-',
        designation: refId(doc.designation),
        designationName: doc.designation?.name || '-',
        designationCode: doc.designation?.code || '-',
        shift: doc.shift || '-',
        employmentType: doc.employmentType || '-',
        createdAt: doc.createdAt,
    };

    if (!fullAccess) return base;

    const full = {
        ...base,
        dob: toDateOnly(doc.dob),
        phone: doc.phone || '',
        gender: doc.gender || '-',
        secondaryJobTitle: refId(doc.secondaryJobTitle),
        secondaryJobTitleName: doc.secondaryJobTitle?.name || '-',
        workerType: doc.workerType || '-',
        timeType: doc.timeType || '-',
        workMode: doc.workMode || '-',
        probationPolicy: doc.probationPolicy || '-',
        noticePeriod: doc.noticePeriod || '-',
        legalEntity: doc.legalEntity || '-',
        businessUnit: doc.businessUnit || '-',
        location: doc.location || '-',
        costCenter: doc.costCenter || '-',
        reportingToId: refId(doc.manager),
        reportingTo: personName(doc.manager),
        dottedLineManagerId: refId(doc.dottedLineManager),
        dottedLineManager: personName(doc.dottedLineManager),
        loginRole: doc.loginRole || '-',
        inviteToLogin: doc.inviteToLogin ?? false,
        onboardingFlow: doc.onboardingFlow || '-',
        leavePlan: doc.leavePlan || '-',
        weeklyOff: doc.weeklyOff?.length ? doc.weeklyOff.join(', ') : '-',
        holidayList: doc.holidayList || '-',
        attendanceCaptureScheme: doc.attendanceCaptureScheme || '-',
        attendancePenalisationPolicy: doc.attendancePenalisationPolicy || '-',
        attendanceNumber: doc.attendanceNumber || '-',
        expensePolicy: doc.expensePolicy || '-',
        overtimePolicy: doc.overtimePolicy || '-',
        addressLine1: doc.address?.line1 || '-',
        city: doc.address?.city || '-',
        state: doc.address?.state || '-',
        country: doc.address?.country || '-',
        zip: doc.address?.zip || '-',
        emergencyContactName: doc.emergencyContact?.name || '-',
        emergencyContactRelationship: doc.emergencyContact?.relationship || '-',
        emergencyContactPhone: doc.emergencyContact?.phone || '-',
        updatedAt: doc.updatedAt,
        action: {
            view: 1,
            edit: isHrUser ? 1 : 0,
            delete: 0,
            makeInActive: isHrUser && doc.status === 'active' ? 1 : 0,
            makeActive: isHrUser && doc.status !== 'active' ? 1 : 0,
        },
    };

    if (!isHrUser) return full;

    const statutory = Object.entries(doc.compensation?.statutory || {})
        .filter(([, enabled]) => enabled)
        .map(([key]) => key.toUpperCase())
        .join(', ');

    return {
        ...full,
        payGroup: doc.compensation?.payGroup || '-',
        salaryStructure: doc.compensation?.salaryStructure || '-',
        annualSalary: doc.compensation?.annualSalary ?? '-',
        payBand: doc.compensation?.payBand || '-',
        payGrade: doc.compensation?.payGrade || '-',
        statutory: statutory || '-',
    };
}

module.exports = { formatFlatEmployee };