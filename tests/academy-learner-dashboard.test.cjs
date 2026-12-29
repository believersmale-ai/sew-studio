// Presentation regression only: synthetic records, no database, account or network access.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const source = fs.readFileSync(path.join(__dirname, "../src/components/academy/LearnerDashboard.tsx"), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true
} });
const mod = { exports: {} };
const mock = name => {
  if (name === "next/link") return { __esModule:true, default: ({href, children, ...props}) => React.createElement("a",{href,...props},children) };
  if (name === "next/image") return { __esModule:true, default: () => null };
  if (name === "./MaterialLibrary") return { MaterialLibrary: ({scope}) => React.createElement("div", { "data-material-scope":scope }) };
  if (name === "./SignOutButton") return { SignOutButton: () => React.createElement("button",null,"Sign out") };
  if (name === "./CourseCover") return { CourseCover: () => null };
  if (name.endsWith(".module.css")) return { __esModule:true, default:new Proxy({}, {get:(_t,p)=>String(p)}) };
  return require(name);
};
new Function("require","module","exports",outputText)(mock,mod,mod.exports);
const {LearnerDashboard}=mod.exports;
const learner={fullName:"Sample Learner",email:"preview@example.invalid",authKind:"email"};
const course=(title,slug,lessonCount,done,completedAt=null,lastLessonId=null)=>({id:slug,title,slug,lessonCount,done,completedAt,lastLessonId,subtitle:"",level:"Beginner",category:"Fashion",coverMediaId:null,accent:"#800020",minutes:30,learners:1});
const render=(courses=[],certificates=[],l=learner)=>renderToStaticMarkup(React.createElement(LearnerDashboard,{learner:l,data:{courses,certificates,streak:0}}));

test("student dashboard prioritizes current enrolled work and reports actual progress",()=>{
 const html=render([course("Sample completed","completed",2,2,"2026-12-20"),course("Sample active","active",8,3,null,"lesson-3"),course("Sample new","new",5,0)], [{code:"DEMO-TEST-ONLY",courseTitle:"Sample completed",issuedAt:"2026-12-20"}]);
 assert.match(html,/aria-label="Sample active progress"[^>]*|aria-valuenow="38"/);
 assert.match(html,/aria-valuenow="38"[^>]*aria-label="Sample active progress"/);
 assert.match(html,/href="\/academy\/learn\/active\?lesson=lesson-3"[^>]*>.*?Continue learning/);
 assert.match(html,/href="\/api\/academy\/certificates\/DEMO-TEST-ONLY\/pdf"/);
 assert.match(html,/data-material-scope="session"/);
 const cards=html.slice(html.indexOf('id="my-courses"'));
 assert.ok(cards.indexOf("Sample active")<cards.indexOf("Sample new")&&cards.indexOf("Sample new")<cards.indexOf("Sample completed"));
});
test("unstarted student has honest empty states and access to enrolment catalogue",()=>{
 const html=render();
 assert.match(html,/No courses started/);
 assert.match(html,/Choose a published course and enrol to start learning/);
 assert.match(html,/No certificates yet/);
 assert.doesNotMatch(html,/role="progressbar"/);
 assert.match(html,/href="\/academy"/);
 assert.match(html,/Sign out/);
 assert.doesNotMatch(render([],[],{...learner,authKind:"studio"}),/Sign out/);
});
