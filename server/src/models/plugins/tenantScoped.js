const mongoose = require('mongoose');
const { getTenantId } = require('../../utils/tenantScope');

const TENANT_SCOPED_COLLECTIONS = new Set([
  'employees', 'departments', 'designations', 'attendances', 'leaverequests',
  'leavetypes', 'payrolls', 'salaries', 'approvals', 'auditlogs',
  'notifications', 'organizations', 'counters',
  'campuses', 'academicyears', 'students', 'faculties', 'schoolclasses',
  'sections', 'educationdepartments', 'programs', 'subjects', 'enrollments',
  'facultyassignments', 'educationattendancesessions', 'educationattendancerecords', 'studentqrcredentials',
  'educationtimetableentries', 'attendancecorrectionrequests',
  'guardianstudentlinks', 'educationfeeinvoices', 'educationfeepayments', 'educationexams', 'educationexamresults',
  'educationtransportroutes', 'educationtransportassignments', 'educationlibrarybooks', 'educationlibraryloans', 'educationhostelrooms', 'educationhostelallocations',
  'educationpaymentorders', 'educationgradescales', 'educationreportcards',
  'notificationpreferences', 'educationreminderruns',
]);

const QUERY_OPERATIONS = [
  'count', 'countDocuments', 'deleteMany', 'deleteOne', 'distinct', 'find', 'findOne',
  'findOneAndDelete', 'findOneAndRemove', 'findOneAndReplace', 'findOneAndUpdate',
  'replaceOne', 'update', 'updateMany', 'updateOne',
];

function sameId(a, b) {
  return String(a?._id || a) === String(b?._id || b);
}

function tenantObjectId(tenantId) {
  if (!mongoose.Types.ObjectId.isValid(tenantId)) {
    throw new Error('Tenant scope contains an invalid tenant identifier');
  }
  return new mongoose.Types.ObjectId(tenantId);
}

function rejectTenantMutation(update) {
  if (!update || typeof update !== 'object') return;
  if (Array.isArray(update)) {
    throw new Error('Update pipelines are not allowed on tenant-scoped models');
  }
  const operatorUpdate = Object.keys(update).some((key) => key.startsWith('$'));
  const buckets = operatorUpdate ? Object.values(update).filter((value) => value && typeof value === 'object' && !Array.isArray(value)) : [update];
  for (const bucket of buckets) {
    if (Object.keys(bucket).some((path) => path === 'tenantId' || path.startsWith('tenantId.'))) {
      throw new Error('tenantId is immutable and cannot be changed by an update');
    }
  }
  if (update.$rename && Object.values(update.$rename).some((target) => target === 'tenantId' || String(target).startsWith('tenantId.'))) {
    throw new Error('tenantId cannot be targeted by $rename');
  }
}

function scopeLookup(lookup, tenantId, salt) {
  if (!lookup || typeof lookup !== 'object') return;
  const fromCollection = typeof lookup.from === 'string' ? lookup.from : lookup.from?.coll;
  if (typeof fromCollection !== 'string') {
    throw new Error('Unsupported $lookup source; tenant-safe collection scoping cannot be guaranteed');
  }

  const isTenantScoped = TENANT_SCOPED_COLLECTIONS.has(fromCollection);
  if (!isTenantScoped) {
    throw new Error(`Aggregation lookup into global/unscoped collection "${fromCollection}" is not allowed from tenant-scoped models`);
  }
  const pipeline = Array.isArray(lookup.pipeline) ? [...lookup.pipeline] : [];
  if (pipeline[0]?.$search || pipeline[0]?.$searchMeta
    || pipeline[0]?.$vectorSearch || pipeline[0]?.$documents) {
    throw new Error('Tenant-scoped $lookup search stages require an explicit tenant-aware search pipeline');
  }
  if (lookup.localField && lookup.foreignField) {
    const variable = `__tenantJoin_${salt}`;
    lookup.let = { ...(lookup.let || {}), [variable]: `$${lookup.localField}` };
    pipeline.unshift({ $match: { $expr: { $eq: [`$${lookup.foreignField}`, `$$${variable}`] } } });
    delete lookup.localField;
    delete lookup.foreignField;
  }

  // Recursively scope nested lookups, facets and unions inside the
  // tenant-owned foreign collection's pipeline.
  scopePipeline(pipeline, tenantId, `${salt}_lookup`);
  lookup.pipeline = [{ $match: { tenantId } }, ...pipeline];
}

function scopePipeline(pipeline, tenantId, prefix = 'root') {
  for (let index = 0; index < pipeline.length; index += 1) {
    const stage = pipeline[index];
    if (!stage || typeof stage !== 'object') continue;
    if (stage.$out || stage.$merge) {
      throw new Error('Write aggregation stages are not allowed on tenant-scoped models');
    }
    if (stage.$lookup) scopeLookup(stage.$lookup, tenantId, `${prefix}_${index}`);
    if (stage.$facet) {
      for (const [name, nested] of Object.entries(stage.$facet)) {
        scopePipeline(nested, tenantId, `${prefix}_${index}_${name}`);
      }
    }
    if (stage.$unionWith) {
      if (typeof stage.$unionWith === 'string') {
        if (!TENANT_SCOPED_COLLECTIONS.has(stage.$unionWith)) {
          throw new Error(`Aggregation union with global/unscoped collection "${stage.$unionWith}" is not allowed from tenant-scoped models`);
        }
        stage.$unionWith = { coll: stage.$unionWith, pipeline: [{ $match: { tenantId } }] };
      } else if (stage.$unionWith.coll) {
        const union = stage.$unionWith;
        if (!TENANT_SCOPED_COLLECTIONS.has(union.coll)) {
          throw new Error(`Aggregation union with global/unscoped collection "${union.coll}" is not allowed from tenant-scoped models`);
        }
        const unionPipeline = Array.isArray(union.pipeline) ? [...union.pipeline] : [];
        if (unionPipeline[0]?.$search || unionPipeline[0]?.$searchMeta
          || unionPipeline[0]?.$vectorSearch || unionPipeline[0]?.$documents) {
          throw new Error('Tenant-scoped $unionWith search stages require an explicit tenant-aware search pipeline');
        }
        scopePipeline(unionPipeline, tenantId, `${prefix}_${index}_union`);
        stage.$unionWith.pipeline = [{ $match: { tenantId } }, ...unionPipeline];
      } else {
        throw new Error('Unsupported $unionWith source; tenant-safe collection scoping cannot be guaranteed');
      }
    }
    if (stage.$graphLookup) {
      if (!TENANT_SCOPED_COLLECTIONS.has(stage.$graphLookup.from)) {
        throw new Error(`Graph lookup into global/unscoped collection "${stage.$graphLookup.from}" is not allowed from tenant-scoped models`);
      }
      stage.$graphLookup.restrictSearchWithMatch = {
        $and: [stage.$graphLookup.restrictSearchWithMatch || {}, { tenantId }],
      };
    }
  }
}

function tenantScopedPlugin(schema, options = {}) {
  const required = options.required !== undefined ? options.required : process.env.NODE_ENV !== 'test';
  const allowUnscopedTests = options.allowUnscopedTests !== false;
  schema.add({
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required,
      immutable: true,
      index: false,
    },
  });

  // Populate tenantId before Mongoose's validation phase; pre('save') is
  // too late because required validators have already run by then.
  schema.pre('validate', function assignTenantBeforeValidation(next) {
    const tenantId = getTenantId();
    if (!tenantId) {
      if (required && process.env.NODE_ENV !== 'test') {
        return next(new Error(`Tenant context is required to write ${schema.options.collection || 'tenant-scoped'} data`));
      }
      return next();
    }
    if (this.tenantId && !sameId(this.tenantId, tenantId)) {
      return next(new Error('Document tenantId does not match the active tenant context'));
    }
    if (this.isNew) this.tenantId = tenantObjectId(tenantId);
    return next();
  });

  schema.pre('deleteOne', { document: true, query: false }, function enforceTenantDocumentDelete(next) {
    const tenantId = getTenantId();
    if (!tenantId && process.env.NODE_ENV !== 'test') {
      return next(new Error(`Tenant context is required to delete ${this.constructor.modelName}`));
    }
    if (tenantId && required && !this.tenantId) {
      return next(new Error(`Cannot delete ${this.constructor.modelName}: document has no tenantId; run the approved tenant data migration`));
    }
    if (tenantId && this.tenantId && !sameId(this.tenantId, tenantId)) {
      return next(new Error('Document belongs to a different tenant and cannot be deleted in this tenant context'));
    }
    return next();
  });

  schema.pre('save', function enforceTenantImmutability(next) {
    const tenantId = getTenantId();
    if (!this.isNew && this.isModified('tenantId')) {
      return next(new Error('tenantId is immutable and cannot be changed'));
    }
    if (!this.isNew && required && !tenantId && process.env.NODE_ENV !== 'test') {
      return next(new Error(`Tenant context is required to save ${this.constructor.modelName}`));
    }
    if (!this.isNew && required && tenantId && !this.tenantId) {
      return next(new Error(`Cannot save ${this.constructor.modelName}: existing document has no tenantId; run the approved tenant data migration`));
    }
    if (!this.isNew && tenantId && this.tenantId && !sameId(this.tenantId, tenantId)) {
      return next(new Error('Document belongs to a different tenant and cannot be saved in this tenant context'));
    }
    if (this.isNew && required && !this.tenantId) {
      return next(new Error(`Tenant context is required to create ${this.constructor.modelName}`));
    }
    return next();
  });

  schema.pre('insertMany', function enforceTenantOnInsertMany(next, documents) {
    const tenantId = getTenantId();
    if (!tenantId) {
      if (process.env.NODE_ENV === 'test' && allowUnscopedTests) return next();
      return next(new Error(`Tenant context is required to insert ${schema.options.collection || 'tenant-scoped'} documents`));
    }
    const objectId = tenantObjectId(tenantId);
    for (const document of documents) {
      if (document.tenantId && !sameId(document.tenantId, objectId)) {
        return next(new Error('Bulk insert contains a document from another tenant'));
      }
      document.tenantId = objectId;
    }
    return next();
  });

  schema.pre(QUERY_OPERATIONS, function applyTenantFilter() {
    const tenantId = getTenantId();
    if (!tenantId) {
      if (process.env.NODE_ENV === 'test' && allowUnscopedTests) return;
      throw new Error(`Tenant context is required to query ${schema.options.collection || 'tenant-scoped'} data`);
    }
    const scopedId = tenantObjectId(tenantId);
    const filter = this.getFilter() || {};
    this.setQuery({ $and: [filter, { tenantId: scopedId }] });

    const operation = this.op;
    if (['update', 'updateMany', 'updateOne', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'].includes(operation)) {
      const update = this.getUpdate();
      const isReplacement = ['replaceOne', 'findOneAndReplace'].includes(operation);

      if (isReplacement) {
        if (!update || Array.isArray(update) || Object.keys(update).some((key) => key.startsWith('$'))) {
          throw new Error('Tenant-scoped replacement operations require a replacement document, not update operators');
        }
        if (update.tenantId && !sameId(update.tenantId, scopedId)) {
          throw new Error('Replacement document tenantId does not match the active tenant context');
        }
        // For replacement upserts, tenantId belongs in the replacement
        // document itself. Adding $setOnInsert would turn a replacement
        // document into an invalid mixed replacement/operator update.
        this.setUpdate({ ...update, tenantId: scopedId });
        this.setOptions({ overwriteImmutable: true });
        return;
      }

      rejectTenantMutation(update);
      if (this.getOptions().upsert) {
        const nextUpdate = { ...(update || {}) };
        nextUpdate.$setOnInsert = { ...(nextUpdate.$setOnInsert || {}), tenantId: scopedId };
        this.setUpdate(nextUpdate);
        // Mongoose normally strips immutable paths from query updates. This
        // option is safe here because all client attempts to mutate tenantId
        // were rejected above and only this middleware adds the insert value.
        this.setOptions({ overwriteImmutable: true });
      }
    }
  });

  schema.pre('estimatedDocumentCount', function rejectEstimatedCount() {
    if (getTenantId() || (process.env.NODE_ENV !== 'test' && required)) {
      throw new Error('estimatedDocumentCount is not tenant-safe; use countDocuments instead');
    }
  });

  schema.pre('aggregate', function applyAggregateTenantScope() {
    const tenantId = getTenantId();
    if (!tenantId) {
      if (process.env.NODE_ENV === 'test' && allowUnscopedTests) return;
      throw new Error(`Tenant context is required to aggregate ${schema.options.collection || 'tenant-scoped'} data`);
    }
    const scopedId = tenantObjectId(tenantId);
    const pipeline = this.pipeline();
    if (pipeline.some((stage) => stage.$out || stage.$merge)) {
      throw new Error('Write aggregation stages are not allowed on tenant-scoped models');
    }
    if (pipeline[0]?.$search || pipeline[0]?.$searchMeta || pipeline[0]?.$vectorSearch || pipeline[0]?.$documents) {
      throw new Error('This aggregation stage requires an explicit tenant-aware search filter');
    }
    if (pipeline[0]?.$geoNear) {
      const existing = pipeline[0].$geoNear.query || {};
      pipeline[0].$geoNear.query = { $and: [existing, { tenantId: scopedId }] };
    } else {
      pipeline.unshift({ $match: { tenantId: scopedId } });
    }
    scopePipeline(pipeline, scopedId);
  });
}

module.exports = tenantScopedPlugin;
module.exports.TENANT_SCOPED_COLLECTIONS = TENANT_SCOPED_COLLECTIONS;
