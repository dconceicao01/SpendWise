-- Writes one statement per pg_cron job, so jobs can be recreated after a restore.
select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command)
from cron.job
where jobname is not null
order by jobname;

select format(
  'select cron.alter_job(jobid, active := false) from cron.job where jobname = %L;',
  jobname
)
from cron.job
where jobname is not null and not active
order by jobname;
