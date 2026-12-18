# Sewsiness UI progress – approved for pull request

Source base: believersmale-ai/sew-studio at ccb1ba2705f48b316b4c61f0607629dac8b6f94f. The owner approved the reviewed UI changes on 17 December 2026 and authorized a commit and pull request to main. Merge and production deployment are not part of this approval.

The owner approved review of the complete UI update in place of per-batch approvals. Snapshot references point to the separately delivered review packages, not tracked repository assets. Checkmarks indicate a local presentation pass, not acceptance or production testing. Screenshots are actual local app renderings with synthetic records or real access/no-data states; no live customer data. Routes requiring a server session or unavailable data are marked limited. Live authenticated staging validation is still pending.

Inventory: 33 internal workspace views, 52 URL routes (including aliases and marketing/legal pages), 92 detected dialog/title/native confirmation declarations. Dynamic dialog modes share implementations. Inline disclosures and tabs are part of their owning screen.

## Dashboards

| Status | Workspace screen / view key | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | Dashboard (dashboard) | Urgent orders; money rows; four actions; production counts; active orders. More contains search and setup. Assistant/trends removed. | Local browser snapshot ([PNG](snapshots/studio-dashboard.png)) |
| [x] Local | Business projection (projection) | Summary; meaningful trends only, plain rows when flat or single-point. | Local browser snapshot ([PNG](snapshots/studio-business-projection.png)) |

| Status | URL route | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | /academy/me | Shared typography and control treatment; preserve learning/session access. | Access/link-required state only ([PNG](snapshots/route-academy-me.png)) |
| [x] Local | /admin/academy/certification/analytics | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification-analytics.png)) |
| [x] Local | /admin/experience | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-experience.png)) |
| [x] Local | /admin | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-admin.png)) |
| [x] Local | /app | Existing alias to the 33-view studio workspace; signed-out and registration forms included. | Studio screenshots (alias) |
| [x] Local | /customer-portal | Shared typography, responsive spacing and controls; preserve portal workflow. | Access/link-required state only ([PNG](snapshots/route-customer-portal.png)) |
| [x] Local | /freelancer | Shared typography, responsive spacing and controls; preserve portal workflow. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-freelancer.png)) |
| [x] Local | /studio | Existing alias to the 33-view studio workspace; signed-out and registration forms included. | Studio screenshots (alias) |

## Lists

| Status | Workspace screen / view key | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | Customers (customers) | Compact counts, filters, customer rows and registration. | Local browser snapshot ([PNG](snapshots/studio-customers.png)) |
| [x] Local | Orders (orders) | Counts, priority filters and compact rows; preserve all pricing and statuses. | Local browser snapshot ([PNG](snapshots/studio-orders.png)) |
| [x] Local | Production board (board) | Stage counts and work rows; fitting, task and measurement shortcuts. | Local browser snapshot ([PNG](snapshots/studio-production-board.png)) |
| [x] Local | Fittings (fittings) | Compact summary, search, upcoming and recent rows. | Local browser snapshot ([PNG](snapshots/studio-fittings.png)) |
| [x] Local | Tasks (tasks) | Staff and trainee filters; one new-task action. | Local browser snapshot ([PNG](snapshots/studio-tasks.png)) |
| [x] Local | Other studios (staff-workspaces) | Simple studio rows and access states. | Local browser snapshot ([PNG](snapshots/studio-other-studios.png)) |
| [x] Local | Finance (payments) | Money rows, receipt and balance lists, trends in disclosure. | Local browser snapshot ([PNG](snapshots/studio-finance.png)) |
| [x] Local | Market runs (accra-runs) | Simple trip lists, supplier shortcut and single add action. | Local browser snapshot ([PNG](snapshots/studio-market-runs.png)) |
| [x] Local | Inventory (assets) | Stock rows, remnant and movement forms. | Local browser snapshot ([PNG](snapshots/studio-inventory.png)) |
| [x] Local | Contacts (contacts) | Supplier/artisan tabs, contact rows and form. | Local browser snapshot ([PNG](snapshots/studio-contacts.png)) |
| [x] Local | Asset register (asset-register) | Plain value rows, filters, asset and maintenance forms. | Local browser snapshot ([PNG](snapshots/studio-asset-register.png)) |
| [x] Local | Team members (team) | Counts in three tabs, no gender tags, no duplicate add/count actions. | Local browser snapshot ([PNG](snapshots/studio-team-members.png)) |
| [x] Local | Community (community) | Plain composer, filters and community posts. | Local browser snapshot ([PNG](snapshots/studio-community.png)) |
| [x] Local | Curriculum (curriculum) | Role-specific programme lists, selection/error states. | Local browser snapshot ([PNG](snapshots/studio-curriculum.png)) |
| [x] Local | Webinars and training (webinars) | Upcoming/past tab counts, live count and schedule form. | Local browser snapshot ([PNG](snapshots/studio-webinars-and-training.png)) |
| [x] Local | Portfolio (portfolio) | Staff filter, compact summary and completed-work gallery. | Local browser snapshot ([PNG](snapshots/studio-portfolio.png)) |
| [x] Local | Messages (messages) | Channel counts, search and existing compose/history flow. | Local browser snapshot ([PNG](snapshots/studio-messages.png)) |
| [x] Local | My jobs (my-jobs) | Active work, tasks and completed work counts in headings. | Local browser snapshot ([PNG](snapshots/studio-my-jobs.png)) |
| [x] Local | Ready-to-wear management (ready-to-wear) | Product/stock rows and verified sales; preserve checkout and payment logic. | Local browser snapshot ([PNG](snapshots/studio-ready-to-wear-management.png)) |

| Status | URL route | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | /academy | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-academy.png)) |
| [x] Local | /admin/academy/assessments/moderation | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-assessments-moderation.png)) |
| [x] Local | /admin/academy/certification/candidates | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification-candidates.png)) |
| [x] Local | /admin/academy/certification/registry | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification-registry.png)) |
| [x] Local | /admin/academy | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Access/link-required state only ([PNG](snapshots/route-admin-academy.png)) |
| [x] Local | /admin/academy/staff | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Access/link-required state only ([PNG](snapshots/route-admin-academy-staff.png)) |
| [x] Local | /admin/team | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-team.png)) |
| [x] Local | /admin/trainings/interest | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-trainings-interest.png)) |
| [x] Local | /admin/trainings | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-trainings.png)) |
| [x] Local | /manage/ready-to-wear | Shared typography, responsive spacing and controls; preserve portal workflow. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-manage-ready-to-wear.png)) |
| [x] Local | /ready-to-wear/[shopId] | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-ready-to-wear-shopid.png)) |
| [x] Local | /ready-to-wear | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-ready-to-wear.png)) |
| [x] Local | /training | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-training.png)) |

## Details

| Status | Workspace screen / view key | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | Customer profile (customer) | One summary and collapsed shipment/remote preferences/consultation sections; retain measurement and history. | Local browser snapshot ([PNG](snapshots/studio-customer-profile.png)) |
| [x] Local | Order detail (order) | Clean journey, invoice, receipt, costing, measurement, payment and print controls. | Local browser snapshot ([PNG](snapshots/studio-order-detail.png)) |
| [x] Local | True costing (costing) | Cost/profit rows, accuracy history, filters and query states. | Local browser snapshot ([PNG](snapshots/studio-true-costing.png)) |
| [x] Local | Training progress (progress) | Trainee selection and learning states; preserve grading. | Local browser snapshot ([PNG](snapshots/studio-training-progress.png)) |
| [x] Local | Certificates (certificate) | Trainee selection and clear certificate states; preserve award rules. | Local browser snapshot ([PNG](snapshots/studio-certificates.png)) |
| [x] Local | About studio (about-studio) | Original handbook content and states. | Local browser snapshot ([PNG](snapshots/studio-about-studio.png)) |

| Status | URL route | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | /academy/[slug] | Shared typography and control treatment; preserve learning/session access. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-academy-slug.png)) |
| [x] Local | /academy/learn/[slug] | Shared typography and control treatment; preserve learning/session access. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-academy-learn-slug.png)) |
| [x] Local | /academy/live/[id] | Shared typography and control treatment; preserve learning/session access. | Access/link-required state only ([PNG](snapshots/route-academy-live-id.png)) |
| [x] Local | /design-review | Shared typography, responsive spacing and controls; preserve portal workflow. | Access/link-required state only ([PNG](snapshots/route-design-review.png)) |
| Reference only | /our-story | Marketing/legal content intentionally unchanged; inventory and reference only. | Local browser snapshot ([PNG](snapshots/route-our-story.png)) |
| Reference only | / | Marketing/legal content intentionally unchanged; inventory and reference only. | Local browser snapshot ([PNG](snapshots/route-.png)) |
| [x] Local | /portal | Shared typography, responsive spacing and controls; preserve portal workflow. | Access/link-required state only ([PNG](snapshots/route-portal.png)) |
| Reference only | /privacy | Marketing/legal content intentionally unchanged; inventory and reference only. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-privacy.png)) |
| Reference only | /products/studio-systems | Marketing/legal content intentionally unchanged; inventory and reference only. | Local browser snapshot ([PNG](snapshots/route-products-studio-systems.png)) |
| [x] Local | /ready-to-wear/payment | Shared typography, responsive spacing and controls; preserve portal workflow. | Access/link-required state only ([PNG](snapshots/route-ready-to-wear-payment.png)) |
| Reference only | /terms | Marketing/legal content intentionally unchanged; inventory and reference only. | Local browser snapshot ([PNG](snapshots/route-terms.png)) |

## Forms

| Status | Workspace screen / view key | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | New order (new-order) | Clean collapsible form sections with existing fields and cost logic. | Local browser snapshot ([PNG](snapshots/studio-new-order.png)) |
| [x] Local | Style assist (style-assist) | Clean customer selector; retain style concept generation. | Local browser snapshot ([PNG](snapshots/studio-style-assist.png)) |
| [x] Local | Quick quote (quote) | Plain garment, fabric, labour and cost fields. | Local browser snapshot ([PNG](snapshots/studio-quick-quote.png)) |

| Status | URL route | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | /academy/sign-in | Shared typography and control treatment; preserve learning/session access. | Access/link-required state only ([PNG](snapshots/route-academy-sign-in.png)) |
| [x] Local | /academy/verify/[code] | Shared typography and control treatment; preserve learning/session access. | Access/link-required state only ([PNG](snapshots/route-academy-verify-code.png)) |
| [x] Local | /academy/verify | Shared typography and control treatment; preserve learning/session access. | Local browser snapshot ([PNG](snapshots/route-academy-verify.png)) |
| [x] Local | /admin/academy/assessments | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-assessments.png)) |
| [x] Local | /admin/academy/curriculum | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-curriculum.png)) |
| [x] Local | /admin/academy/materials | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-materials.png)) |
| [x] Local | /admin/forgot-password | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-forgot-password.png)) |
| [x] Local | /admin/reset-password | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Access/link-required state only ([PNG](snapshots/route-admin-reset-password.png)) |
| [x] Local | /forgot-password | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-forgot-password.png)) |
| [x] Local | /freelancer/verify | Shared typography, responsive spacing and controls; preserve portal workflow. | Limited: route error / unavailable in isolated environment ([PNG](snapshots/route-freelancer-verify.png)) |
| [x] Local | /ready-to-wear/track | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-ready-to-wear-track.png)) |
| [x] Local | /remote-measurements | Shared typography, responsive spacing and controls; preserve portal workflow. | Access/link-required state only ([PNG](snapshots/route-remote-measurements.png)) |
| [x] Local | /reset-password | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-reset-password.png)) |
| [x] Local | /verify-certificate | Shared typography, responsive spacing and controls; preserve portal workflow. | Local browser snapshot ([PNG](snapshots/route-verify-certificate.png)) |

## Settingss

| Status | Workspace screen / view key | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | My profile (profile) | Profile, professional details and password controls. | Local browser snapshot ([PNG](snapshots/studio-my-profile.png)) |
| [x] Local | Studio SOPs (studio-sop) | SOP handbook and procedure register. | Local browser snapshot ([PNG](snapshots/studio-studio-sops.png)) |
| [x] Local | Studio settings (settings) | Grouped disclosures, existing fields and settings handlers. | Local browser snapshot ([PNG](snapshots/studio-studio-settings.png)) |

| Status | URL route | UI changes | Snapshot |
| --- | --- | --- | --- |
| [x] Local | /admin/academy/certification/award-details | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification-award-details.png)) |
| [x] Local | /admin/academy/certification/branding | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification-branding.png)) |
| [x] Local | /admin/academy/certification | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-academy-certification.png)) |
| [x] Local | /admin/integrations | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-integrations.png)) |
| [x] Local | /admin/roles | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-roles.png)) |
| [x] Local | /admin/website | Shared typography, responsive spacing, cleaner sections and controls; original admin permissions and handlers. | Local browser snapshot ([PNG](snapshots/route-admin-website.png)) |

## Forms, dialogs and overlays

Detected modal titles, shared dialog implementations and native browser confirmations are below. The same component may present several modes. Native confirm/prompt messages are preserved. No mutation is executed during snapshot review. Selected common modal workflows have individual snapshots; not every conditional modal state was independently exercised.

### Forms and detail overlays

| Source (line) | Component or mode | Title / trigger |
| --- | --- | --- |
| src/components/atelier/AppShell.tsx:794 | AppShell | "workspace-menu-title" |
| src/components/atelier/AvatarCropDialog.tsx:49 | AvatarCropDialog | Adjust profile picture |
| src/components/atelier/ForcePasswordChange.tsx:42 | ForcePasswordChange | Custom overlay |
| src/components/atelier/GettingStartedDialog.tsx:39 | GettingStartedDialog | Recommended first steps |
| src/components/atelier/ResponsiveForm.tsx:30 | ResponsiveForm | {title} |
| src/components/atelier/StudioRegistrationFields.tsx:91 | StudioRegistrationDialog | Studio registration |
| src/components/atelier/TeamPasswordResetDialog.tsx:49 | TeamPasswordResetDialog | <KeyRound className="h-5 w-5 text-[#800020]" aria-hidden="true" /> {result ? "Temporary password created" : "Reset password?"} |
| src/components/atelier/TraineeRegistrationFields.tsx:71 | TraineeRegistrationDialog | Registration details |
| src/components/atelier/clean/OwnerDashboard.tsx:77 | OwnerDashboard | "Record payment" |
| src/components/atelier/clean/OwnerDashboard.tsx:80 | OwnerDashboard | "Search studio" |
| src/components/atelier/clean/OwnerDashboard.tsx:84 | OwnerDashboard | "Studio setup" |
| src/components/atelier/clean/OwnerDashboard.tsx:87 | OwnerDashboard | "Business activity" |
| src/components/atelier/clean/WorkspaceUI.tsx:45 | CleanDialog | {title} |
| src/components/shop/ReadyToWearStore.tsx:22 | ReadyToWearStore | "Order garment" |
| src/components/site/TrainingSessions.tsx:79 | TrainingSessions | {result.alreadyRegistered ? "You are already signed up" : "You are signed up"} |
| src/components/site/TrainingSessions.tsx:92 | TrainingSessions | Reserve your place |
| src/views/AssetRegister.tsx:185 | AssetDialog | {isNew ? "Add Asset" : detail.data?.name \|\| "Asset"} |
| src/views/Assets.tsx:92 | Assets | "Record stock movement" |
| src/views/Assets.tsx:93 | Assets | "Edit stock item" |
| src/views/Certificate.tsx:748 | IssueDialog | <Award className="w-5 h-5 text-[#800020]" /> Issue certificate |
| src/views/Contacts.tsx:167 | ContactDialog | {isNew ? `Add ${noun}` : `Edit ${noun}`} |
| src/views/Curriculum.tsx:1088 | ProgramFormDialog | {mode === "create" ? "New training program" : "Edit training program"} |
| src/views/Curriculum.tsx:1223 | UnitFormDialog | {unit ? "Edit unit of competency" : "New unit of competency"} |
| src/views/CustomerProfile.tsx:842 | CustomerProfile | {galleryPreview?.title\|\|"Image"} |
| src/views/CustomerProfile.tsx:1234 | EditPersonalDialog | Edit customer |
| src/views/CustomerProfile.tsx:1586 | AddMeasurementDialog | New measurement session |
| src/views/Customers.tsx:515 | AddCustomerDialog | "Add customer" |
| src/views/Messages.tsx:601 | SendMessageDialog | <span className="w-7 h-7 rounded-full bg-[#800020]/10 text-[#800020] flex items-center justify-center"> <Send className="w-4 h-4" /> </span> Send new message |
| src/views/OrderDetail.tsx:1308 | PaymentDialog | Record payment |
| src/views/OrderDetail.tsx:1407 | FittingDialog | Schedule fitting |
| src/views/OrderDetail.tsx:1477 | TaskDialog | Add task |
| src/views/OrderDetail.tsx:1575 | EditImageDialog | Design image |
| src/views/OrderDetail.tsx:1674 | EditOrderDialog | Edit order |
| src/views/Orders.tsx:195 | Orders | "New order" |
| src/views/Progress.tsx:1085 | LogDialog | Dialog body (title may be supplied by a nested component) |
| src/views/Progress.tsx:1149 | LogForm | Log a training entry |
| src/views/Progress.tsx:1615 | GradeDialog | Dialog body (title may be supplied by a nested component) |
| src/views/Progress.tsx:1693 | GradeForm | Grade assignment |
| src/views/Tasks.tsx:1062 | NewTaskDialog | {editing ? "Edit Task" : "New Task"} |
| src/views/Tasks.tsx:1246 | GradeDialog | Dialog body (title may be supplied by a nested component) |
| src/views/Tasks.tsx:1305 | GradeForm | <span className="w-7 h-7 rounded-full bg-[#800020]/10 text-[#800020] flex items-center justify-center"> <GraduationCap className="w-4 h-4" /> </span> Grade assignment |
| src/views/Team.tsx:439 | Team | Freelancer login created |
| src/views/Team.tsx:1317 | AddMemberDialog | {manual ? "Add existing account" : "Create new account"} |
| src/views/Team.tsx:1555 | AddTraineeDialog | {credentials?"Trainee registered":"Register trainee"} |
| src/views/Team.tsx:1827 | AssignJobDialog | Assign a job |
| src/views/Team.tsx:1979 | AddFreelancerDialog | Add freelancer |
| src/views/Team.tsx:2238 | EditTraineeDialog | Edit trainee profile |
| src/views/Team.tsx:2530 | EditMemberDialog | Edit member details |
| src/views/Team.tsx:2647 | EditFreelancerDialog | Working terms |
| src/views/Webinars.tsx:186 | Webinars | {editing ? "Edit session" : "Schedule a session"} |

### Settings and system overlays

| Source (line) | Component or mode | Title / trigger |
| --- | --- | --- |
| src/app/admin/AdminPortalClient.tsx:565 | ShopDetailPanel | {shop?.name \|\| "Studio details"} |

### Confirmations and destructive actions

| Source (line) | Component or mode | Title / trigger |
| --- | --- | --- |
| src/app/admin/AcademyRequests.tsx:9 | AcademyRequests | action+" Academy access? Existing plan limits remain." |
| src/app/admin/AdminPortalClient.tsx:575 | ShopDetailPanel | "Change academy access for this studio?" |
| src/app/admin/AdminPortalClient.tsx:576 | ShopDetailPanel | "Activate verified Academy coverage through the selected expiry?" |
| src/app/admin/AdminPortalClient.tsx:592 | ShopDetailPanel | action==="approve"?"Approve this request and activate the requested plan? Payment must be verified separately.":"Decline this request without changing |
| src/app/admin/BulkTrialExtension.tsx:6 | BulkTrialExtension | "Extend all "+count+" trial studios by "+days+" days, including expired and suspended trials?" |
| src/app/admin/MemberLimits.tsx:7 | Editor | "Update member capacity? Existing accounts will not be removed." |
| src/app/admin/academy/AcademyAdmin.tsx:140 | AcademyAdmin | "Delete this course, its lessons and all learner progress?" |
| src/app/admin/academy/AcademyAdmin.tsx:154 | AcademyAdmin | `Delete "${l.title}"?` |
| src/app/admin/academy/materials/page.tsx:12 | MaterialEditor | "Confirm this document contains no confidential trainer instructions, marking schemes or answer keys before releasing it to apprentices." |
| src/app/admin/academy/staff/AcademyStaffAdmin.tsx:139 | AcademyStaffAdmin | "Reset this staff member's password and sign them out?" |
| src/app/admin/academy/staff/AcademyStaffAdmin.tsx:140 | AcademyStaffAdmin | "Disable this account and sign the person out?" |
| src/app/admin/roles/RolesAdmin.tsx:61 | reset | "Restore every role to its built-in access? Your changes will be lost." |
| src/app/admin/team/TeamAdmin.tsx:122 | TeamAdmin | `Reset the password for ${a.fullName}? They will be signed out.` |
| src/app/admin/team/TeamAdmin.tsx:124 | TeamAdmin | `Disable ${a.fullName}? They will be signed out and cannot sign in until you enable them again.` |
| src/app/admin/trainings/TrainingsAdmin.tsx:63 | remove | `Delete "${r.title}" and its ${r.signedUp} sign-up${r.signedUp === 1 ? "" : "s"}?` |
| src/app/admin/website/WebsiteEditor.tsx:69 | remove | `Delete “${img.name \|\| "this picture"}” from the library?` |
| src/app/admin/website/WebsiteEditor.tsx:184 | save | "Publish all unsaved website changes?" |
| src/app/admin/website/WebsiteEditor.tsx:193 | reset | "Restore all website text and links to the original defaults? Your edits will be lost." |
| src/components/atelier/ConfirmDeleteDialog.tsx:40 | ConfirmDeleteDialog | {title} |
| src/components/quotes/SavedQuotes.tsx:119 | SavedQuotes | "Delete this quote?" |
| src/components/shop/ReadyToWearManager.tsx:29 | raw | `Stock adjustment for ${v.size}/${v.color} (current ${v.stock}). Enter positive quantity to add or negative to remove.` |
| src/components/shop/ReadyToWearManager.tsx:34 | cancelManual | "Cancel this unpaid manual order and restore reserved stock?" |
| src/components/shop/ReadyToWearManager.tsx:35 | verifyManual | "Confirm that you independently checked your Mobile Money or bank statement and RECEIVED the full payment?" |
| src/components/shop/ReadyToWearManager.tsx:38 | archive | p.archived_at?"Restore as an unpublished draft?":"Archive this product? Existing orders and stock will be retained." |
| src/views/AccraRuns.tsx:174 | TripCard | "Delete this trip and its list?" |
| src/views/AssetRegister.tsx:203 | AssetDialog | `Remove ${detail.data?.name}? Its maintenance history is deleted too.` |
| src/views/AssetRegister.tsx:228 | AssetDialog | "Delete this maintenance entry?" |
| src/views/Certificate.tsx:503 | CertificateForTrainee | Revoke this certificate? |
| src/views/Contacts.tsx:184 | ContactDialog | `Remove ${initial.name}?` |
| src/views/Curriculum.tsx:793 | ManagerView | Delete this programme? |
| src/views/Curriculum.tsx:1013 | UnitCard | Remove this unit? |
| src/views/CustomerProfile.tsx:886 | CustomerProfile | "Delete this customer?" |
| src/views/Fittings.tsx:247 | Fittings | "Delete this fitting?" |
| src/views/OrderDetail.tsx:1093 | OrderDetail | "Delete this order?" |
| src/views/Progress.tsx:903 | TrainingLogRow | Delete this log entry? |
| src/views/StyleAssist.tsx:309 | handleGenerate | "Replace unsaved concepts with a new generation?" |
| src/views/Tasks.tsx:723 | Tasks | "Delete this task?" |
| src/views/Team.tsx:394 | Team | "Remove linked member?" |
| src/views/Team.tsx:834 | FreelancersCard | Remove freelancer? |
| src/views/Team.tsx:2746 | RemoveMemberDialog | "Remove from studio?" |
| src/views/Webinars.tsx:158 | Webinars | `Delete "${s.title}"?` |

## Validation and release gate

- [x] UI-RULES.md created and used in local screen groups.
- [x] Shared header, rows, buttons, empty/loading/error and form presentation.
- [x] Exact-lockfile production build completed.
- [x] Existing regression suite: 46 passing tests.
- [ ] Authenticated end-to-end test of real protected admin/academy, freelancer and customer records. No production credentials or database used.
- [x] Owner reviewed the UI and explicitly approved creation of the pull request.
- [x] Owner authorized the commit and pull request to main.
- [ ] Merge and deploy (separate release decision).

See individual screenshots and validation report for review coverage and limitations.

## Follow-up: remove duplicate headers

- [x] One shared responsive workspace masthead, one visible page title and one notification control across all 33 studio views.
- [x] Repeated profile and selected settings headings removed; unique content headings and functional labels retained.
- [x] Duplicate desktop sign-in branding and mobile sign-in title removed; accessible sign-in heading retained.
- [x] Refreshed 44 local screenshot previews (all workspace views and selected related screens).
- [x] Header audit: 72/72 cases passed at 320, 390, 768 and 1366 px; no document-level overflow in audited cases.
- [x] Exact-lockfile production build and all 46 regression tests passed after the follow-up.
- [x] Owner approved this follow-up and authorized a pull request. Merge and deployment remain pending.

The new gallery marks refreshed evidence separately from the previous review. Earlier snapshots of other screens are historical and are not proof of latest rendering.
- [x] Desktop sidebar retains the existing logo but no longer repeats the studio title or account block. Account actions remain in the top-bar account menu; the logo moves into the shared header when the sidebar is hidden.

## Follow-up: mobile navigation and feature discoverability

- [x] Reread UI-RULES.md before updating the shared workspace navigation and owner dashboard.
- [x] Dashboard: retained approved urgent orders, money, four quick actions, production and active orders. Restored action centre, recent activity, upcoming appointments, staff workload, six-month income and business health in Studio overview. Studio search, setup and business activity are reachable from More.
- [x] All studio list, detail, form and settings destinations: searchable, section-grouped navigation shared by mobile and desktop; restored Fittings and True costing to the authorized menu. Other studios remains reachable for eligible signed-in users. No route deletion or API changes.
- [x] Mobile More: scrollable full-height modal; accessible close, search, section selection, visible active state, sign-out and account navigation. Mobile bottom navigation keeps up to four direct role-appropriate destinations plus More.
- [x] Production build passed on the exact dependency lockfile.
- [x] Existing and new regression tests: 53/53 passed.
- [x] Browser navigation audit: 23 cases passed, zero browser errors, covering seven role/permission configurations at 320, 390 and 414 px; plus owner destination clicks and desktop menu consistency. Owner test fixture exposed 33 allowed navigation entries including dashboard tools. Audited mobile controls met 44 px minimum and did not cause horizontal overflow.
- [x] Real local-build snapshots captured with synthetic data in the review package.
- [ ] Authenticate against real staging users and exercise end-to-end writes, billing and payment workflows before release. This review did not mutate production data.
- [x] Owner reviewed the follow-up and authorized the commit and pull request to main on 17 December 2026.
- [ ] Merge and deployment (separate release decision).

The earlier header cleanup was merged in PR #281. This approved follow-up is based on that merge and remains separate from main until reviewed and approved for merge.

## Follow-up: Academy-wide official curriculum and drafts

This is the explicitly requested functional enhancement, separate from the earlier presentation-only redesign. Existing brand and shared UI components are retained.

- [x] Official curriculum: Academy-wide and specific-studio scope; draft list, editor, preview, publication confirmation and published list.
- [x] Loading, empty and error states; existing trainer feedback and access restrictions retained.
- [x] Shared published curriculum across existing and future eligible studios; private draft storage, explicit publication and studio-scoped learner records.
- [x] Existing programmes preserved. Studio curriculum labels shared programmes and allows entitled staff and trainees to browse published Academy-wide outlines.
- [x] Exact-lockfile production build passed; 57/57 regression tests passed.
- [x] All 133 migrations applied successfully to a fresh embedded PostgreSQL database, retaining a seeded prior studio programme; 11 integration groups passed.
- [x] Browser checks: draft creation, editing, preview, incomplete-publication guard, confirmation/cancel/publication, load error and retry, 320px and 390px layouts, 44px controls, no browser errors. Browser data is synthetic.
- [x] Owner reviewed the Academy-wide curriculum and draft workflow and authorized the pull request on 17 December 2026.
- [ ] Staging verification with actual authenticated Academy users and deployment of the matching migration and app version. Production remains untouched.

## Recovery: feature availability and branded login

- [x] Distinct platform switch, Academy eligibility and menu refresh states; studio-scope refresh and stale-response rejection.
- [x] Published Academy-wide outline list and detail including loading, empty and error states; restricted operational APIs.
- [x] Restore original mobile login photography and gold action, single logo, complete registration and responsive controls.
- [x] Administrator restore-core action: explicit confirmation, audit record and no modification of plan/role/Academy flags.
- [ ] Remote CI build, unit and dependency checks; isolated database checks and real mobile screenshot review. Local development workspace inaccessible during recovery; not claimed as verified.
- [ ] Production deployment and live authenticated validation.

## Follow-up: published online courses visible to studios

- [x] Curriculum (eligible studio and outline-only mode): shared Academy online course catalogue, distinct from apprenticeship programmes, scoped loading, empty and retry states.
- [x] Webinars & training: published Academy courses shown independently of studio-scheduled sessions, including when studio sessions fail to load.
- [x] Same existing course details and learner sign-in links; no duplicate content, new database schema or training permission changes.
- [ ] CI production build, automated isolated database catalogue test, and mobile review (local environment failed to start).



## Follow-up: open Academy courses in the LMS

- [x] Reread UI-RULES.md; preserve Sewsiness identity and existing authentication, course permissions and data.
- [x] Studio Curriculum and Webinars & training links enter the lesson player directly.
- [x] Academy course list (`/academy/learn`): published rows, empty guidance, loading/error state, existing role/platform catalogue gate for studio-only sessions.
- [x] Lesson detail (`/academy/learn/[slug]`), My learning (`/academy/me`) and learner verification (`/academy/sign-in`): dedicated branded LMS navigation without the public website shell; existing progress and materials retained.
- [x] Public course detail (`/academy/[slug]`): public overview remains accessible for visitors; signed-in users enter the LMS.
- [x] TypeScript and exact-lockfile production build passed. Seven new automated navigation and access-preservation tests passed; wired into release validation.
- [x] Final browser audit: 21 page/viewport checks at 320, 390 and 1280px, covering learner sessions, studio-only verification with prefilled email, combined sessions, public visitor redirection, course navigation and no horizontal overflow. All LMS navigation targets at least 44px; zero browser errors. Isolated synthetic database fixtures, not production records.
- [x] Core business, registration, Academy, menu and mobile regression tests: 51 passed (58 including the 7 new LMS tests).
- [ ] Review, merge, deployment and authenticated production validation pending.


## Follow-up: existing studio accounts enter the LMS without verification

- [x] Reread approved UI rules. User explicitly requested existing accounts no longer need separate verification for learning; scoped authentication change only.
- [x] Existing verified studio session resolves a permanent, separate learner identity by account ID; no email-code request, second registration form or new independent learner cookie.
- [x] Existing email-only learners, saved progress and OTP flow preserved; matching email does not silently merge identities or confer private approved-session material access.
- [x] Course library, lesson player, My learning, live classroom and learner sign-in use the same session resolution. Restricted studios receive the existing clean unavailable state rather than a public verification prompt.
- [x] Individual free course enrolment, progress and quizzes use the existing APIs with narrowly scoped studio-plan write exemption. Private apprenticeship eligibility, role/platform controls, publication and materials restrictions remain intact.
- [x] Exact-lockfile production build and TypeScript passed; 62 local regression tests passed (11 LMS/auth, 47 core and 4 mobile).
- [x] Local production-build browser audit: nine snapshots/checks at 320, 390 and 1280px; verified direct studio lesson entry, profile and navigation, expiry-independent free course enrolment and progress writes, public verification unchanged, no horizontal overflow or browser errors. Synthetic database and account fixtures only.
- [ ] Isolated PostgreSQL migration/auth/persistence integration test configured in release-validation workflow; CI result pending. Apply migration before production app deployment; authenticated production verification pending.

## Academy curriculum and public website follow-up — 18 December 2026

- [x] /admin/academy — atomic course ordering control, compact management menu; same order used by public and signed-in learning catalogues.
- [x] /admin/academy/curriculum — active programmes, suggested templates, withdrawn archive, draft review, confirm withdraw/restore.
- [x] Studio curriculum — browse suggested templates; copy/customize modal, edit an unused studio copy, existing cohort-only withdrawn programme.
- [x] Team trainee registration and edit — withdrawn programmes cannot receive new enrolments; unchanged enrolments preserved.
- [x] /academy and / — course-first discovery, compact mobile course rows and responsive links, distinct error/empty states; registration, sessions, certificates and shopping entry points preserved.
- [x] Public shared header/footer — touch target and narrow-screen footer grid fixes.
- [ ] Review production deployment and migration results after approval. No production data changed during development.
