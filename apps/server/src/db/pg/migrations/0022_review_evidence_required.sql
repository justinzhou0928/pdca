alter table app.reviews drop constraint if exists reviews_evidence_check;
alter table app.reviews drop constraint if exists reviews_achieved_evidence_check;
alter table app.reviews add constraint reviews_evidence_required_check
  check (evidence is not null) not valid;