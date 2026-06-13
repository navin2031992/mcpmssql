import { getPool, sql } from '../database.js';
import { tables, MAX_ROWS } from '../config.js';
import { sanitizeDate, optionalStr, optionalInt } from '../guard.js';
export const jobTools = [
    {
        name: 'im_get_job_status',
        description: 'Check the status of IntelliMatch batch jobs/processes. Useful for verifying overnight runs completed and identifying failures.',
        inputSchema: {
            type: 'object',
            properties: {
                run_date: {
                    type: 'string',
                    description: 'Date to check (YYYY-MM-DD). Defaults to today.',
                },
                job_name: {
                    type: 'string',
                    description: 'Filter by job name (partial match)',
                },
                status: {
                    type: 'string',
                    description: 'Status filter: RUNNING | COMPLETED | FAILED | WAITING (omit for all)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 50, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_load_status',
        description: 'Check data load / file ingestion status. Shows records received, loaded, and any errors. Key morning check for confirming source data arrived.',
        inputSchema: {
            type: 'object',
            properties: {
                load_date: {
                    type: 'string',
                    description: 'Load date (YYYY-MM-DD). Defaults to today.',
                },
                source_system: {
                    type: 'string',
                    description: 'Filter by source system name (partial match)',
                },
                status: {
                    type: 'string',
                    description: 'Status filter: COMPLETED | FAILED | PARTIAL | PENDING (omit for all)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 50, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_error_log',
        description: 'Retrieve recent errors and warnings from the IntelliMatch error log. Filter by severity, job, or date range.',
        inputSchema: {
            type: 'object',
            properties: {
                from_date: {
                    type: 'string',
                    description: 'Start date (YYYY-MM-DD). Defaults to today.',
                },
                to_date: {
                    type: 'string',
                    description: 'End date (YYYY-MM-DD). Defaults to from_date.',
                },
                severity: {
                    type: 'string',
                    description: 'ERROR | WARNING | INFO (default: ERROR)',
                },
                job_name: {
                    type: 'string',
                    description: 'Filter by job name (partial match)',
                },
                limit: {
                    type: 'number',
                    description: `Max rows (default 50, max ${MAX_ROWS})`,
                },
            },
            required: [],
        },
    },
    {
        name: 'im_get_pending_processes',
        description: 'List all IntelliMatch processes/jobs that are currently running or waiting to run. Useful for monitoring live processing.',
        inputSchema: {
            type: 'object',
            properties: {
                job_name: {
                    type: 'string',
                    description: 'Filter by job name (partial match)',
                },
            },
            required: [],
        },
    },
];
export async function handleJobTool(name, args) {
    switch (name) {
        case 'im_get_job_status': return getJobStatus(args);
        case 'im_get_load_status': return getLoadStatus(args);
        case 'im_get_error_log': return getErrorLog(args);
        case 'im_get_pending_processes': return getPendingProcesses(args);
        default: throw new Error(`Unknown job tool: ${name}`);
    }
}
async function getJobStatus(args) {
    const today = new Date().toISOString().slice(0, 10);
    const runDate = sanitizeDate(optionalStr(args, 'run_date') ?? today);
    const jobName = optionalStr(args, 'job_name');
    const status = optionalStr(args, 'status');
    const limit = optionalInt(args, 'limit', 50);
    const pool = await getPool();
    const req = pool.request()
        .input('runDate', sql.Date, runDate)
        .input('limit', sql.Int, limit);
    if (jobName)
        req.input('jobName', sql.NVarChar(200), `%${jobName}%`);
    if (status)
        req.input('status', sql.NVarChar(20), status.toUpperCase());
    const res = await req.query(`
    SELECT TOP (@limit)
      JOB_ID,
      JOB_NAME,
      RUN_DATE,
      START_TIME,
      END_TIME,
      DATEDIFF(SECOND, START_TIME, ISNULL(END_TIME, GETDATE())) AS duration_secs,
      STATUS,
      RECORDS_PROCESSED,
      ERROR_COUNT,
      CREATED_DATE
    FROM ${tables.jobLog}
    WHERE CAST(RUN_DATE AS DATE) = @runDate
      ${jobName ? 'AND JOB_NAME LIKE @jobName' : ''}
      ${status ? 'AND STATUS   = @status' : ''}
    ORDER BY START_TIME DESC
  `);
    return fmt(res.recordset, `Job status for ${runDate}: ${res.recordset.length} job(s)`);
}
async function getLoadStatus(args) {
    const today = new Date().toISOString().slice(0, 10);
    const loadDate = sanitizeDate(optionalStr(args, 'load_date') ?? today);
    const sourceSystem = optionalStr(args, 'source_system');
    const status = optionalStr(args, 'status');
    const limit = optionalInt(args, 'limit', 50);
    const pool = await getPool();
    const req = pool.request()
        .input('loadDate', sql.Date, loadDate)
        .input('limit', sql.Int, limit);
    if (sourceSystem)
        req.input('sourceSystem', sql.NVarChar(200), `%${sourceSystem}%`);
    if (status)
        req.input('status', sql.NVarChar(20), status.toUpperCase());
    const res = await req.query(`
    SELECT TOP (@limit)
      LOAD_ID,
      LOAD_NAME,
      SOURCE_SYSTEM,
      LOAD_DATE,
      RECORDS_RECEIVED,
      RECORDS_LOADED,
      ERROR_COUNT,
      RECORDS_RECEIVED - RECORDS_LOADED AS records_rejected,
      STATUS,
      CREATED_DATE
    FROM ${tables.dataLoad}
    WHERE CAST(LOAD_DATE AS DATE) = @loadDate
      ${sourceSystem ? 'AND SOURCE_SYSTEM LIKE @sourceSystem' : ''}
      ${status ? 'AND STATUS        = @status' : ''}
    ORDER BY CREATED_DATE DESC
  `);
    const summary = res.recordset.length === 0
        ? 'No loads found.'
        : `Total loads: ${res.recordset.length}  |  ` +
            `Failed: ${res.recordset.filter((r) => r['STATUS'] === 'FAILED').length}`;
    return fmt(res.recordset, `Data load status for ${loadDate}: ${summary}`);
}
async function getErrorLog(args) {
    const today = new Date().toISOString().slice(0, 10);
    const fromDate = sanitizeDate(optionalStr(args, 'from_date') ?? today);
    const toDate = sanitizeDate(optionalStr(args, 'to_date') ?? fromDate);
    const severity = optionalStr(args, 'severity') ?? 'ERROR';
    const jobName = optionalStr(args, 'job_name');
    const limit = optionalInt(args, 'limit', 50);
    const pool = await getPool();
    const req = pool.request()
        .input('fromDate', sql.Date, fromDate)
        .input('toDate', sql.Date, toDate)
        .input('severity', sql.NVarChar(20), severity.toUpperCase())
        .input('limit', sql.Int, limit);
    if (jobName)
        req.input('jobName', sql.NVarChar(200), `%${jobName}%`);
    const res = await req.query(`
    SELECT TOP (@limit)
      el.ERROR_ID,
      el.JOB_ID,
      jl.JOB_NAME,
      el.ERROR_CODE,
      el.ERROR_MESSAGE,
      el.SEVERITY,
      el.LOG_TIME,
      el.CONTEXT_INFO
    FROM ${tables.errorLog} el
    LEFT JOIN ${tables.jobLog} jl ON jl.JOB_ID = el.JOB_ID
    WHERE CAST(el.LOG_TIME AS DATE) BETWEEN @fromDate AND @toDate
      AND el.SEVERITY = @severity
      ${jobName ? 'AND jl.JOB_NAME LIKE @jobName' : ''}
    ORDER BY el.LOG_TIME DESC
  `);
    return fmt(res.recordset, `Error log (${severity}) ${fromDate} → ${toDate}: ${res.recordset.length} entries`);
}
async function getPendingProcesses(args) {
    const jobName = optionalStr(args, 'job_name');
    const pool = await getPool();
    const req = pool.request();
    if (jobName)
        req.input('jobName', sql.NVarChar(200), `%${jobName}%`);
    const res = await req.query(`
    SELECT TOP 100
      JOB_ID,
      JOB_NAME,
      RUN_DATE,
      START_TIME,
      DATEDIFF(MINUTE, START_TIME, GETDATE()) AS running_mins,
      STATUS,
      RECORDS_PROCESSED
    FROM ${tables.jobLog}
    WHERE STATUS IN ('RUNNING', 'WAITING')
      ${jobName ? 'AND JOB_NAME LIKE @jobName' : ''}
    ORDER BY START_TIME ASC
  `);
    return fmt(res.recordset, `Pending/running processes: ${res.recordset.length} found`);
}
function fmt(rows, header) {
    const text = rows.length === 0
        ? `${header}\n\nNo records found.`
        : `${header}\n\n${JSON.stringify(rows, null, 2)}`;
    return { content: [{ type: 'text', text }] };
}
//# sourceMappingURL=jobs.js.map