set local lock_timeout='2s';
alter table public.company_vehicles
 add column vehicle_category varchar(45),
 add column model_series varchar(80),
 add column trim_package varchar(100),
 add column transmission varchar(48),
 add column body_style varchar(48),
 add column paint_color varchar(50),
 add column odometer_km integer, add constraint vehicle_odometer_valid check (odometer_km between 0 and 9999999) not valid;
alter table public.company_vehicle_expenses
 add column other_detail varchar(30), add constraint vehicle_other_type check (other_detail is null or (expense_type='other' and other_detail in ('HGS','Muayene','Trafik cezası'))) not valid;
