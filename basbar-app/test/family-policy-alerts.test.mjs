import test from "node:test";
import assert from "node:assert/strict";
import {currentFamilyPolicies,familyPolicyRemainingDays,familyPolicyWarnings} from "../src/lib/family-policy-alerts.ts";
const record=(id,end)=>({id,asset_id:"car1",policy_kind:"traffic",end_date:end});
test("renewed policy supersedes old expired traffic policy",()=>{
 const rows=[record("old","2026-01-01"),record("new","2027-01-01")];
 assert.deepEqual(currentFamilyPolicies(rows).map(x=>x.id),["new"]);
 assert.equal(familyPolicyWarnings(rows,"2026-12-15",30).length,1);
 assert.equal(familyPolicyWarnings(rows,"2026-11-01",30).length,0);
});
test("expired DASK and near-term casco show reminders independently",()=>{
 const rows=[
 {...record("dask","2026-12-10"),asset_id:"home1",policy_kind:"dask"},
 {...record("casco","2026-12-20"),policy_kind:"casco"},
 ];
 assert.equal(familyPolicyWarnings(rows,"2026-12-15",30).length,2);
 assert.equal(familyPolicyRemainingDays("2026-12-20","2026-12-15"),5);
});
