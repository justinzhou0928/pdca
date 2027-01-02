alter table app.objectives add column if not exists priority text not null default 'p2';

alter table app.objectives drop constraint if exists objectives_priority_check;
alter table app.objectives add constraint objectives_priority_check check (priority in ('p1', 'p2', 'p3'));