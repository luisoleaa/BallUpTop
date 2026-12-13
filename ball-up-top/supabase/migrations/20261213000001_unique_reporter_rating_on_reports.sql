-- Reports had no guard against the same user reporting the same review
-- multiple times -- each click on reportReviewAction inserted a fresh row,
-- artificially inflating a review's report count in the moderation queue.
-- A unique constraint turns a repeat report into a 23505 insert error,
-- which lib/actions/reports.ts now translates into a friendly message.
alter table public.reports
  add constraint reports_reporter_id_rating_id_key unique (reporter_id, rating_id);
