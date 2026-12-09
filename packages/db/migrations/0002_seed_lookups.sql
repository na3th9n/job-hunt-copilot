-- Application statuses are data, not code (decision D6). Labels match the
-- statuses used in the owner's current tracking sheet (spec §5).
insert into public.application_statuses (key, label, sort_order, is_terminal) values
  ('applied', 'Applied', 10, false),
  ('under_review', 'Under review', 20, false),
  ('referred', 'Referred', 25, false),
  ('oa', 'OA', 30, false),
  ('assessment_done', 'Assessment done', 35, false),
  ('take_home', 'Take-home', 40, false),
  ('interview_scheduled', 'Interview scheduled', 50, false),
  ('interview', 'Interview', 55, false),
  ('offer', 'Offer', 60, true),
  ('rejected', 'Rejected', 70, true),
  ('not_pursuing', 'Not pursuing', 80, true),
  ('incomplete', 'Incomplete?', 85, false),
  ('expired', 'Expired', 90, true)
on conflict (key) do nothing;
