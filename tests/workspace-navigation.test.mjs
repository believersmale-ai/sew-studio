import { test } from "node:test";
import assert from "node:assert/strict";
import { canShowNavigationItem, filterNavigationSections, matchesNavigationItem, navigationItemKey, primaryNavigation, uniqueNavigationSections } from "../src/lib/workspace-navigation.ts";
import { MENU_DEFINITIONS, menuForView } from "../src/lib/menu-config.ts";

const rows = [
  {to:"dashboard",label:"Dashboard"}, {to:"customers",label:"Customers"}, {to:"orders",label:"Orders"},
  {to:"board",label:"Production board"}, {to:"fittings",label:"Fittings"}, {to:"tasks",label:"Tasks"},
  {to:"quote",label:"Quotes"}, {to:"payments",label:"Finance"}, {to:"costing",label:"True cost"},
  {to:"curriculum",label:"Curriculum"}, {to:"webinars",label:"Webinars & training"}, {to:"team",label:"Team members"},
];
const sections=[{label:"Daily operations",items:rows.slice(0,6)},{label:"Finance",items:rows.slice(6,9)},{label:"Learning",items:rows.slice(9)}];

test("Finance and True cost keep their existing permission keys and consistent labels",()=>{
  assert.equal(MENU_DEFINITIONS.find(item=>item.key==="payments").label,"Finance");
  assert.equal(MENU_DEFINITIONS.find(item=>item.key==="costing").label,"True cost");
  assert.equal(menuForView("payments"),"payments");
  assert.equal(menuForView("costing"),"costing");
});
test("Fittings and True cost stay visible for users with existing access",()=>{
  assert.equal(canShowNavigationItem(rows[4],menuForView,{fittings:true},{fittings:{view:true,edit:false}},"madam"),true);
  assert.equal(canShowNavigationItem(rows[8],menuForView,{costing:true},{costing:{view:true,edit:true}},"staff"),true);
});
test("Disabled features and denied role access remain excluded, even in search",()=>{
  assert.equal(canShowNavigationItem(rows[4],menuForView,{fittings:false},null,"madam"),false);
  assert.equal(canShowNavigationItem(rows[8],menuForView,{costing:true},{costing:{view:false,edit:false}},"staff"),false);
  const filtered=sections.map(s=>({...s,items:s.items.filter(i=>canShowNavigationItem(i,menuForView,{fittings:false,costing:false},null,"madam"))}));
  assert.deepEqual(filterNavigationSections(filtered,"true costing"),[]);
  assert.deepEqual(filterNavigationSections(filtered,"fittings"),[]);
});
test("Trainee orders and board cannot surface without the existing trainer grants",()=>{
  for(const item of [rows[2],rows[3]]){
    assert.equal(canShowNavigationItem(item,menuForView,null,{}, "trainee"),false);
    assert.equal(canShowNavigationItem(item,menuForView,null,{}, "trainee",{orders:true,board:true}),true);
  }
  assert.equal(canShowNavigationItem(rows[3],menuForView,{board:false},{},"trainee",{board:true}),false);
});
test("Bottom navigation allows five authorized destinations, even with duplicate or denied priorities",()=>{
  assert.deepEqual(primaryNavigation(rows,["dashboard","dashboard","settings","customers","orders","payments","fittings","tasks"]).map(x=>x.to),["dashboard","customers","orders","payments","fittings"]);
  assert.deepEqual(primaryNavigation(rows,["dashboard","settings"]).map(x=>x.to),["dashboard"]);
});
test("Complete menu includes all permitted destinations even when the bottom bar shows up to five",()=>{
  assert.deepEqual(filterNavigationSections(sections).flatMap(s=>s.items).map(i=>i.to),rows.map(i=>i.to));
  assert.deepEqual(filterNavigationSections(sections,"","Finance")[0].items.map(i=>i.to),["quote","payments","costing"]);
});
test("Search supports case, matching multiple words, feature terminology, and punctuation",()=>{
  assert.equal(matchesNavigationItem(rows[1],"Customers","Take measurement"),true);
  assert.equal(matchesNavigationItem(rows[1],"Customers","MEASUREMENTS"),true);
  assert.equal(matchesNavigationItem(rows[8],"Finance","true-cost"),true);
  assert.equal(matchesNavigationItem(rows[8],"Finance","true costing"),true);
  assert.equal(matchesNavigationItem(rows[7],"Finance","payments"),true);
  assert.equal(matchesNavigationItem(rows[10],"Learning","ACADEMY training"),true);
  assert.equal(matchesNavigationItem({to:"ready-to-wear",label:"Ready-to-wear shop"},"Resources","ready to wear"),true);
  assert.equal(matchesNavigationItem({to:"profile",label:"My profile"},"Account","password"),true);
  assert.equal(matchesNavigationItem(rows[4],"Studio","unrelated"),false);
});
test("Dashboard utility dialogs have distinct navigation keys and matching terms",()=>{
  const overview={to:"dashboard",label:"Studio overview",params:{dashboardPanel:"overview"},aliases:["workload"]};
  assert.equal(navigationItemKey(overview),"dashboard:overview");
  assert.notEqual(navigationItemKey(overview),navigationItemKey(rows[0]));
  assert.equal(matchesNavigationItem(overview,"Studio tools","workload"),true);
  assert.equal(matchesNavigationItem(overview,"Studio tools","home"),false);
});

test("Quick and recent destinations appear only once without hiding authorized tools",()=>{
  const overview={to:"dashboard",label:"Studio overview",params:{dashboardPanel:"overview"}};
  const catalog=[{label:"Quick access",items:[rows[1],rows[2]]},{label:"Recently visited",items:[rows[1],rows[4]]},{label:"Studio tools",items:[overview]},...sections];
  const deduplicated=uniqueNavigationSections(catalog);
  const keys=deduplicated.flatMap(s=>s.items.map(navigationItemKey));
  assert.deepEqual(keys.slice(0,3),["customers","orders","fittings"]);
  assert.equal(keys.length,new Set(keys).size);
  assert.deepEqual([...keys].sort(),[...rows.map(navigationItemKey),navigationItemKey(overview)].sort());
  assert.equal(catalog[1].items.length,2,"source catalog is not mutated");
});
