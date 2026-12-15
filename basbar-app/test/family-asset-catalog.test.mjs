import test from "node:test";
import assert from "node:assert/strict";
import {
 VEHICLE_BRANDS,VEHICLE_MODELS,VEHICLE_YEARS,
 APARTMENT_TYPES,PROPERTY_KINDS,validVehicleSelection,
} from "../src/lib/family-asset-catalog.ts";
test("all brand-model lists require a selected brand, model, and valid year",()=>{
 assert.ok(VEHICLE_BRANDS.length>=35);
 assert.ok(VEHICLE_MODELS["Mercedes-Benz"].includes("C Serisi"));
 assert.ok(VEHICLE_MODELS["Togg"].includes("T10X"));
 assert.ok(VEHICLE_YEARS.includes(2026));
 assert.equal(validVehicleSelection("BMW","X5",2022),true);
 assert.equal(validVehicleSelection("BMW","",2022),false);
 assert.equal(validVehicleSelection("BMW","Unlisted Model",2022),false);
 assert.equal(validVehicleSelection("","X5",2022),false);
 assert.equal(validVehicleSelection("BMW","X5",1949),false);
 assert.equal(validVehicleSelection("BMW","X5",2028),false);
});
test("apartment choices are fixed one-to-five plus one",()=>{
 assert.deepEqual([...APARTMENT_TYPES],["1+1","2+1","3+1","4+1","5+1"]);
 assert.equal(PROPERTY_KINDS.apartment,"Daire");
});
