-- After a drive-open run: every apply made exactly one application, with its snapshot and
-- first event. Expect applications = k6's applications_created and zeros in the rest.
with load as (select id from institutions where slug = 'load-college'),
apps as (select a.* from applications a join load on a."institutionId" = load.id)
select
  (select count(*) from apps) as applications,
  (select count(*) from (
    select 1 from apps group by "studentId", "jobProfileId" having count(*) > 1
  ) d) as duplicate_pairs,
  (select count(*) from apps
    where not exists (select 1 from resume_snapshots s where s."applicationId" = apps.id)
  ) as without_snapshot,
  (select count(*) from apps
    where (select count(*) from application_events e where e."applicationId" = apps.id) <> 1
  ) as event_mismatch;
