# Route policy inventory

<!-- GENERATED FILE. Do not edit by hand. -->

**Generated file.** It lists every route the application registers and the
organisation policy each one declares with `@OrgPolicy`
(`src/decorators/orgPolicy.decorator.ts`). Regenerate it with:

```
npm run routes:policy -- --write
```

`src/route-policy/route-inventory.spec.ts` fails when this file is out of
date, and when a route has no policy.

## Enforced and pending

A policy is a requirement on the routes that declare it. Declaring one does
not enforce it: enforcement arrives in later packages. The **Enforced**
column says which routes are already backed (`yes`) and which are not yet
(`pending`); `public` routes show `n/a`, because nothing backs them. A guard
backs a route. An `owned` or `server` route counts as enforced only when its
`@OrgPolicy` names, with the `enforcedBy` option, a spec file under `src/` that
exists and has the route's `METHOD /path` in the title of a test that runs and
calls `expect(` (the **Proved by** column). That is a signpost: it shows that a
test naming the route exists and asserts something; whether its assertions are
sufficient is shown by mutation, not by the inventory. The
pending routes are pinned in
`src/route-policy/pending-enforcement.snapshot.txt`.

Pending refers only to the organisation boundary; every route keeps the authentication and permission guards shown in the Guards column.

Of **332** routes, **320** are enforced (by a guard: self, global, and platform routes with `PlatformGuard`; or, for an owned or server route, by the spec it names), **12** are not applicable (public) and **0** are pending.

| Policy | Routes | Enforced | Not applicable | Pending |
|---|---|---|---|---|
| public | 12 | 0 | 12 | 0 |
| self | 5 | 5 | 0 | 0 |
| owned | 292 | 292 | 0 | 0 |
| platform | 18 | 18 | 0 | 0 |
| server | 0 | 0 | 0 | 0 |
| global | 5 | 5 | 0 | 0 |
| **all** | **332** | **320** | **12** | **0** |

## Policies

Each policy states what a route that declares it must satisfy.

- `public`: Has no AccessGuard; reachable without authentication (rate limiting is not authentication). Returns nothing organisation-owned except what the request itself proves (for example a reset token) or what is deliberately published before sign-in (school branding).
- `self`: Acts only on the account or session named by the token that authenticates the request: an access token, or a refresh, change-password or email-verification token. The token may be checked by a guard or, for named exceptions, in the handler. It never reads or writes another account's data.
- `owned`: Operates on rows that belong to an organisation, directly or through a parent, or on global rows an organisation sees through a link (countries through `organisationcountry`). For an organisation's staff, and for a platform user acting as an organisation, every read, list, write and attach must be limited to that organisation; another organisation's row is not found. For a school-user (teacher) token, the organisation is the one that owns the token's school, and the route may narrow further to that school. A platform user who is not acting as an organisation may read and list across organisations; a create, or an export or push that targets one organisation, must have that organisation named explicitly: by the organisation the token acts in, or, for a platform user who is not acting, by a dedicated `organisationid` field checked against live organisations. It is never inferred from a list filter or from another row the request names, and a caller acting in an organisation cannot name a different one. A route that also admits the application API key is marked as such; that caller is treated as platform.
- `platform`: Must be restricted to platform users as `PlatformGuard` defines them: organisation management, writes to global reference data (countries, roles, permissions), and operations that act on every organisation at once with no scope (bulk recomputes, one-off migrations).
- `server`: Authenticated only by the application API key. Carries no user and no organisation; must be served as platform until the key is retired or scoped.
- `global`: Requires a staff access token. Reads global reference data that no organisation owns and that is the same for every organisation (roles, the permission catalogue). There is no organisation filter. Any rule about what a kind of caller may be offered is enforced where the data is used, not here. Writes to global data are `platform`.

A route used by both a user token and the API key is classified by its user path; the key path is recorded separately.

## Columns

- **Enforced**: `yes` when a guard already backs the policy, or an `owned` or `server` route has a spec that proves it; `n/a` for `public` routes (nothing backs them); `pending` otherwise.
- **Proved by**: for an `owned` or `server` route that is enforced, the spec file named by `enforcedBy`.
- **API key**: `yes` when every `AccessGuard` on the route lists the application API key, so a caller with no user gets through.
- **School-user token**: `yes` when a school-user (teacher or classroom device) access token gets through every guard on the route, derived from the guard metadata: every `AccessGuard` is the access token type with no role list, there is no `PlatformGuard`, and no permission is required. Feature switches such as `LogImportGuard` aside.

Routes admitting the API key: 12. Routes admitting a school-user token: 7.

## Routes

| Method | Path | Handler | Policy | Enforced | Proved by | API key | School-user token | Guards | Note |
|---|---|---|---|---|---|---|---|---|---|
| GET | `/` | AppController.getbase | public | n/a |  |  |  | none |  |
| GET | `/assets/teacher-upload.csv` | AppController.getteacheruploadFile | public | n/a |  |  |  | none | Serves a static CSV template. |
| GET | `/assets/user-upload.csv` | AppController.getstudentuploadFile | public | n/a |  |  |  | none | Serves a static CSV template. |
| GET | `/version` | AppController.getversion | public | n/a |  |  |  | none |  |
| PUT | `/auth/changepassword` | AuthController.changepassword | self | yes |  |  |  | AccessGuard(CHANGEPASSWORD) | Must act only on the account named by the change-password token. |
| POST | `/auth/forgotpassword` | AuthController.forgotpassword | public | n/a |  |  |  | ThrottlerGuard |  |
| POST | `/auth/login` | AuthController.login | public | n/a |  |  |  | ThrottlerGuard | Staff sign-in. |
| POST | `/auth/logout` | AuthController.logout | self | yes |  |  |  | none | Named exception: the bearer token is checked in the handler, not by a guard. |
| POST | `/auth/organisation` | AuthController.switchorganisation | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, ThrottlerGuard | Platform users only: chooses the organisation the new token acts in. |
| POST | `/auth/refreshtoken` | AuthController.createrefreshtoken | self | yes |  |  |  | AccessGuard(REFRESH) | Must act only on the session named by the refresh token. |
| POST | `/auth/school/login` | AuthController.teacherlogin | public | n/a |  |  |  | ThrottlerGuard | School-user (teacher and classroom device) sign-in. |
| PUT | `/auth/sendverificationemail` | AuthController.verifyemail | public | n/a |  |  |  | none |  |
| POST | `/auth/token/validate/changepassword` | AuthController.changepasswordvalidate | public | n/a |  |  |  | none | The reset token in the query proves the request. |
| POST | `/auth/verify` | AuthController.verifyuserbyemailtoken | self | yes |  |  |  | AccessGuard(VERIFYEMAIL) | Must act only on the account named by the email-verification token. |
| DELETE | `/baselinequestion/:baselinequestionid` | BaselinequestionController.deletequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_baseline-endline] |  |
| PUT | `/baselinequestion/activate/:baselinequestionid` | BaselinequestionController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| POST | `/baselinequestion/clone` | BaselinequestionController.clone | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_baseline-endline] |  |
| POST | `/baselinequestion/create` | BaselinequestionController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_baseline-endline] |  |
| PUT | `/baselinequestion/deactivate/:baselinequestionid` | BaselinequestionController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| GET | `/baselinequestion/getall/:curriculumbaselineid` | BaselinequestionController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_baseline-endline] |  |
| PUT | `/baselinequestion/order/:baselinequestionid/:baselinequestionorder` | BaselinequestionController.orderquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| GET | `/certificate/:certificateid` | CertificateController.get | owned | yes | `src/modules/certificate/certificate.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[list_certificate] |  |
| POST | `/certificate/:certificateid/revoke` | CertificateController.revoke | owned | yes | `src/modules/certificate/certificate.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[revoke_certificate] |  |
| POST | `/certificate/candidates` | CertificateController.candidates | owned | yes | `src/modules/certificate/certificate.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[list_certificate] |  |
| POST | `/certificate/issue` | CertificateController.issue | owned | yes | `src/modules/certificate/certificate.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_certificate] |  |
| GET | `/certificate/student/:studentid` | CertificateController.forStudent | owned | yes | `src/modules/certificate/certificate.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[list_certificate] |  |
| GET | `/certificates/verify/:shortcode` | CertificateVerifyController.verify | public | n/a |  |  |  | ThrottlerGuard | Answers with the certificate's snapshot only (or, when revoked, the status and time), for whoever holds the code. |
| GET | `/dropdown/templatetype` | CommonController.getTemplateType | public | n/a |  |  |  | none | Returns a static list of template types. |
| GET | `/country` | CountryController.getAll | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) | Must list only countries linked to the caller's organisation. |
| POST | `/country` | CountryController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_country] | Must list only countries linked to the caller's organisation. |
| DELETE | `/country/:countryid` | CountryController.delete | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[delete_country] | Writes to global reference data (countries) must be restricted to platform users. |
| GET | `/country/:countryid` | CountryController.get | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_country] | Must find only a country linked to the caller's organisation. |
| PUT | `/country/:countryid` | CountryController.update | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[update_country] | Writes to global reference data (countries) must be restricted to platform users. |
| GET | `/country/all` | CountryController.getAllCountries | owned | yes | `src/modules/people-scope.leak.spec.ts` |  | yes | AccessGuard(ACCESS) | Must list only countries linked to the caller's organisation. |
| POST | `/country/create` | CountryController.create | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[create_country] | Writes to global reference data (countries) must be restricted to platform users. |
| DELETE | `/curriculumbaseline/:curriculumbaselineid` | CurriculumBaseLineController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_baseline-endline] |  |
| GET | `/curriculumbaseline/:curriculumbaselineid/download` | CurriculumBaseLineController.getStudentBaselineEndlineResults | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_download_student] |  |
| PUT | `/curriculumbaseline/activate/:curriculumbaselineid/:curriculumid` | CurriculumBaseLineController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| GET | `/curriculumbaseline/all` | CurriculumBaseLineController.getAll | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_baseline-endline] |  |
| POST | `/curriculumbaseline/create` | CurriculumBaseLineController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_baseline-endline] |  |
| PUT | `/curriculumbaseline/deactivate/:curriculumbaselineid` | CurriculumBaseLineController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| GET | `/curriculumbaseline/getcurriculumbaseline/:curriculumbaselineid` | CurriculumBaseLineController.getBaselineId | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_baseline-endline] |  |
| GET | `/curriculumbaseline/query` | CurriculumBaseLineController.getQuery | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_baseline-endline] |  |
| GET | `/curriculumbaseline/school/:curriculumbaselineid` | CurriculumBaseLineController.getBaselineSchool | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_baseline-endline] |  |
| PUT | `/curriculumbaseline/update/:curriculumbaselineid` | CurriculumBaseLineController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_baseline-endline] |  |
| POST | `/curriculum` | CurriculumController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum] |  |
| DELETE | `/curriculum/:curriculumid` | CurriculumController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_curriculum] |  |
| GET | `/curriculum/:curriculumid` | CurriculumController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum] |  |
| PATCH | `/curriculum/:curriculumid` | CurriculumController.patch | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum] |  |
| PUT | `/curriculum/:curriculumid` | CurriculumController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum] |  |
| PUT | `/curriculum/activate/:curriculumid` | CurriculumController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum] |  |
| GET | `/curriculum/all` | CurriculumController.getAllCurriculums | owned | yes | `src/modules/content-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) |  |
| GET | `/curriculum/country/:countryid` | CurriculumController.getCurriculumByCountry | owned | yes | `src/modules/content-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) |  |
| POST | `/curriculum/create` | CurriculumController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_curriculum] |  |
| PUT | `/curriculum/deactivate/:curriculumid` | CurriculumController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum] |  |
| GET | `/curriculum/map` | CurriculumController.map | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum, view_lesson] |  |
| GET | `/curriculum/publication/:curriculumid` | CurriculumController.publication | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum] |  |
| PUT | `/curriculum/publish/:curriculumid` | CurriculumController.publish | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[publish_curriculum] |  |
| PUT | `/curriculum/retire/:curriculumid` | CurriculumController.retire | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[publish_curriculum] |  |
| GET | `/curriculum/tree` | CurriculumController.tree | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum] |  |
| GET | `/curriculum/tree/:curriculumid` | CurriculumController.getcurriculumtree | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum] |  |
| POST | `/document` | DocumentController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_document] |  |
| DELETE | `/document/:documentid` | DocumentController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_document] |  |
| PUT | `/document/:documentid` | DocumentController.updateMetadata | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_document] |  |
| DELETE | `/document/tag/:documentid/:tag` | DocumentController.deleteTag | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_document_tag] |  |
| GET | `/document/tag/:documentid/:tag` | DocumentController.addTag | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_document] |  |
| POST | `/document/upload` | DocumentController.uploadFile | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_document], DeclaredSizeGuard |  |
| POST | `/documenttag` | DocumentTagController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_documenttag] |  |
| DELETE | `/documenttag/:documenttagid` | DocumentTagController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_documenttag] |  |
| GET | `/documenttag/:documenttagid` | DocumentTagController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_documenttag] |  |
| PUT | `/documenttag/:documenttagid` | DocumentTagController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_documenttag] |  |
| POST | `/documenttag/create` | DocumentTagController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_documenttag] |  |
| GET | `/export/:schoolname/students` | ExportController.getstudents | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_download_student] |  |
| GET | `/export/:schoolname/teachers` | ExportController.getteachers | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_teacher] |  |
| GET | `/export/documents/:curriculumid` | ExportController.getQuestions | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_document] |  |
| POST | `/feedback` | FeedbackController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_feedback] |  |
| GET | `/feedback/:feedbackid` | FeedbackController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_feedback] |  |
| POST | `/feedback/create` | FeedbackController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_feedback] |  |
| POST | `/grade` | GradeController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_grade] |  |
| DELETE | `/grade/:gradeid` | GradeController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_grade] |  |
| GET | `/grade/:gradeid` | GradeController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_grade] |  |
| PATCH | `/grade/:gradeid` | GradeController.patch | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_grade] |  |
| PUT | `/grade/:gradeid` | GradeController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_grade] |  |
| PUT | `/grade/activate/:gradeid` | GradeController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_grade] |  |
| GET | `/grade/all` | GradeController.getAllGrades | owned | yes | `src/modules/content-scope.leak.spec.ts` |  | yes | AccessGuard(ACCESS) |  |
| POST | `/grade/create` | GradeController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_grade] |  |
| GET | `/grade/curriculum/:curriculumid` | GradeController.getGradeByCurriculum | owned | yes | `src/modules/content-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) |  |
| PUT | `/grade/deactivate/:gradeid` | GradeController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), AccessGuard(ACCESS), CheckPermissionsGuard[update_grade] |  |
| PUT | `/grade/reorder/:curriculumid` | GradeController.reordergrades | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_grade] |  |
| PUT | `/import/:schoolname/teachers` | ImportController.putteachers | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_import, update_import] |  |
| POST | `/lesson` | LessonController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lesson] |  |
| DELETE | `/lesson/:lessonid` | LessonController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_lesson] |  |
| GET | `/lesson/:lessonid` | LessonController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lesson] |  |
| PATCH | `/lesson/:lessonid` | LessonController.patch | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lesson] |  |
| PUT | `/lesson/:lessonid` | LessonController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lesson] |  |
| PUT | `/lesson/activate/:lessonid` | LessonController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lesson] |  |
| GET | `/lesson/all` | LessonController.getAllLessons | owned | yes | `src/modules/content-scope.leak.spec.ts` |  | yes | AccessGuard(ACCESS) |  |
| GET | `/lesson/content/:lessonid` | LessonController.content | owned | yes | `src/modules/lesson/lesson-page.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lesson] |  |
| POST | `/lesson/create` | LessonController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_lesson] |  |
| PUT | `/lesson/deactivate/:lessonid` | LessonController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lesson] |  |
| PUT | `/lesson/reorder/:levelid` | LessonController.reorderlessons | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lesson] |  |
| POST | `/lesson/update_reward_points` | LessonController.autoupdatelessonprogresspoints | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[update_lesson] | Bulk recompute across all organisations; platform only. |
| GET | `/lesson/learning/:lessonid` | LessonLearningController.getlearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonlearning] |  |
| POST | `/lesson/learning/:lessonid` | LessonLearningController.addlearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_lessonlearning] |  |
| GET | `/lesson/learning/:lessonid/:lessonlearningid` | LessonLearningController.getlearningbyid | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonlearning] |  |
| DELETE | `/lesson/learning/:lessonlearningid` | LessonLearningController.deletelearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_lessonlearning] |  |
| PATCH | `/lesson/learning/:lessonlearningid` | LessonLearningController.patchlearning | owned | yes | `src/modules/lesson/lesson-page.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/learning/:lessonlearningid` | LessonLearningController.updatelearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/learning/activate/:lessonlearningid` | LessonLearningController.activatelearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/learning/deactivate/:lessonlearningid` | LessonLearningController.deactivatelearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/learning/order/:lessonlearningid/:lessonlearningorder` | LessonLearningController.orderlearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/learning/reorder/:lessonid` | LessonLearningController.reorderlearnings | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| GET | `/lesson/plan/:lessonid` | LessonPlanController.getlearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonlearning] |  |
| POST | `/lesson/plan/:lessonid` | LessonPlanController.addplan | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_lessonlearning] |  |
| GET | `/lesson/plan/:lessonid/:lessonplanid` | LessonPlanController.getplanbyid | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonlearning] |  |
| DELETE | `/lesson/plan/:lessonplanid` | LessonPlanController.deleteplan | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_lessonlearning] |  |
| PATCH | `/lesson/plan/:lessonplanid` | LessonPlanController.patchplan | owned | yes | `src/modules/lesson/lesson-page.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/plan/:lessonplanid` | LessonPlanController.updatelearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/plan/activate/:lessonplanid` | LessonPlanController.activateplan | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/plan/deactivate/:lessonplanid` | LessonPlanController.deactivateplan | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/plan/order/:lessonlearningid/:lessonlearningorder` | LessonPlanController.orderlearning | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| PUT | `/lesson/plan/reorder/:lessonid` | LessonPlanController.reorderplans | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonlearning] |  |
| GET | `/lesson/practice/:lessonid` | LessonPracticeController.getpractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonpractice] |  |
| POST | `/lesson/practice/:lessonid` | LessonPracticeController.addpractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_lessonpractice] |  |
| GET | `/lesson/practice/:lessonid/:lessonpracticeid` | LessonPracticeController.getpracticebyid | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonpractice] |  |
| DELETE | `/lesson/practice/:lessonpracticeid` | LessonPracticeController.deletepractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_lessonpractice] |  |
| PATCH | `/lesson/practice/:lessonpracticeid` | LessonPracticeController.patchpractice | owned | yes | `src/modules/lesson/lesson-page.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| PUT | `/lesson/practice/:lessonpracticeid` | LessonPracticeController.updatepractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| PUT | `/lesson/practice/activate/:lessonpracticeid` | LessonPracticeController.activatepractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| PUT | `/lesson/practice/deactivate/:lessonpracticeid` | LessonPracticeController.deactivatepractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| PUT | `/lesson/practice/order/:lessonpracticeid/:lessonpracticeorder` | LessonPracticeController.orderpractice | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| PUT | `/lesson/practice/reorder/:lessonid` | LessonPracticeController.reorderpractices | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonpractice] |  |
| GET | `/lesson/practice/question/:lessonpracticeid` | LessonPracticeQuestionController.getpracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| POST | `/lesson/practice/question/:lessonpracticeid/:questionid/:lessonpracticequestionorder` | LessonPracticeQuestionController.addpracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| DELETE | `/lesson/practice/question/:lessonpracticequestionid` | LessonPracticeQuestionController.deletepracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| PUT | `/lesson/practice/question/activate/:lessonpracticequestionid` | LessonPracticeQuestionController.activatepracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| PUT | `/lesson/practice/question/deactivate/:lessonpracticequestionid` | LessonPracticeQuestionController.deactivatepracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| PUT | `/lesson/practice/question/order/:lessonpracticequestionid/:lessonpracticequestionorder` | LessonPracticeQuestionController.orderpracticequestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| PUT | `/lesson/practice/question/reorder/:lessonpracticeid` | LessonPracticeQuestionController.reorderpracticequestions | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_practice_question] |  |
| GET | `/lesson/quiz/:lessonid` | LessonQuizController.getquiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonquiz] |  |
| POST | `/lesson/quiz/:lessonid` | LessonQuizController.addquiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_lessonquiz] |  |
| GET | `/lesson/quiz/:lessonid/:lessonquizid` | LessonQuizController.getquizbyid | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_lessonquiz] |  |
| DELETE | `/lesson/quiz/:lessonquizid` | LessonQuizController.deletequiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_lessonquiz] |  |
| PATCH | `/lesson/quiz/:lessonquizid` | LessonQuizController.patchquiz | owned | yes | `src/modules/lesson/lesson-page.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| PUT | `/lesson/quiz/:lessonquizid` | LessonQuizController.updatequiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| PUT | `/lesson/quiz/activate/:lessonquizid` | LessonQuizController.activatequiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| PUT | `/lesson/quiz/deactivate/:lessonquizid` | LessonQuizController.deactivatequiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| PUT | `/lesson/quiz/order/:lessonquizid/:lessonquizorder` | LessonQuizController.orderquiz | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| PUT | `/lesson/quiz/reorder/:lessonid` | LessonQuizController.reorderquizzes | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_lessonquiz] |  |
| GET | `/lesson/quiz/question/:lessonquizid` | LessonQuizQuestionController.getquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| POST | `/lesson/quiz/question/:lessonquizid/:questionid/:lessonquizquestionorder` | LessonQuizQuestionController.addquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| DELETE | `/lesson/quiz/question/:lessonquizquestionid` | LessonQuizQuestionController.deletequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| PUT | `/lesson/quiz/question/activate/:lessonquizquestionid` | LessonQuizQuestionController.activatequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| PUT | `/lesson/quiz/question/deactivate/:lessonquizquestionid` | LessonQuizQuestionController.deactivatequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| PUT | `/lesson/quiz/question/order/:lessonquizquestionid/:lessonquizquestionorder` | LessonQuizQuestionController.orderquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| PUT | `/lesson/quiz/question/reorder/:lessonquizid` | LessonQuizQuestionController.reorderquizquestions | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[edit_quiz_question] |  |
| POST | `/level` | LevelController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_level] |  |
| DELETE | `/level/:levelid` | LevelController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_level] |  |
| GET | `/level/:levelid` | LevelController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_level] |  |
| PATCH | `/level/:levelid` | LevelController.patch | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| PUT | `/level/:levelid` | LevelController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| DELETE | `/level/:levelid/image` | LevelController.deleteImage | owned | yes | `src/modules/level/level-image.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| GET | `/level/:levelid/image` | LevelController.getImage | owned | yes | `src/modules/level/level-image.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_level] |  |
| POST | `/level/:levelid/image` | LevelController.uploadImage | owned | yes | `src/modules/level/level-image.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level], DeclaredSizeGuard |  |
| PUT | `/level/activate/:levelid` | LevelController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| GET | `/level/all` | LevelController.getAllLevels | owned | yes | `src/modules/content-scope.leak.spec.ts` |  | yes | AccessGuard(ACCESS) |  |
| POST | `/level/create` | LevelController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_level] |  |
| PUT | `/level/deactivate/:levelid` | LevelController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| PUT | `/level/reorder/:gradeid` | LevelController.reorderlevels | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_level] |  |
| POST | `/level/update_quiz_points` | LevelController.autoupdatelessonprogresspoints | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[update_level] | Bulk recompute across all organisations; platform only. |
| GET | `/level/quiz/question/:levelid` | LevelQuizQuestionController.getquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_level_quiz] |  |
| POST | `/level/quiz/question/:levelid/:questionid/:levelquizquestionorder` | LevelQuizQuestionController.addquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_level_quiz_question] |  |
| DELETE | `/level/quiz/question/:levelquizquestionid` | LevelQuizQuestionController.deletequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_level_quiz_question] |  |
| PUT | `/level/quiz/question/activate/:levelquizquestionid` | LevelQuizQuestionController.activatequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[deactivate_level_quiz_question] |  |
| PUT | `/level/quiz/question/deactivate/:levelquizquestionid` | LevelQuizQuestionController.deactivatequizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[deactivate_level_quiz_question] |  |
| PUT | `/level/quiz/question/order/:levelquizquestionid/:levelquizquestionorder` | LevelQuizQuestionController.orderquizquestion | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[reorder_level_quiz_question] |  |
| PUT | `/level/quiz/question/reorder/:levelid` | LevelQuizQuestionController.reorderquizquestions | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[reorder_level_quiz_question] |  |
| PUT | `/level/quiz/question/setlesson/:levelquizquestionid` | LevelQuizQuestionController.setlesson | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[reorder_level_quiz_question] |  |
| PUT | `/log/import` | LogController.create | owned | yes | `src/modules/log/log-scope.leak.spec.ts` |  | yes | LogImportGuard, AccessGuard(ACCESS), CheckPermissionsGuard | Rows must belong to learners of the uploading teacher's school. |
| GET | `/organisation` | OrganisationController.getall | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[view_organisation] |  |
| POST | `/organisation` | OrganisationController.create | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[create_organisation] |  |
| DELETE | `/organisation/:organisationid` | OrganisationController.delete | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[delete_organisation] |  |
| GET | `/organisation/:organisationid` | OrganisationController.get | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[view_organisation] |  |
| PUT | `/organisation/:organisationid` | OrganisationController.update | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[update_organisation] |  |
| PUT | `/organisation/labels/:organisationid` | OrganisationController.updatelabels | owned | yes | `src/modules/organisation/organisation-labels.scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_organisation] |  |
| GET | `/organisation/mine` | OrganisationController.mine | self | yes |  |  | yes | AccessGuard(ACCESS) | Reads only the organisation named by the caller's own token. |
| POST | `/question` | QuestionController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_question] |  |
| DELETE | `/question/:questionid` | QuestionController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_question] |  |
| GET | `/question/:questionid` | QuestionController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_question] |  |
| PUT | `/question/:questionid` | QuestionController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| PUT | `/question/:questionid/questionidentifier/:questionidentifier` | QuestionController.updateQuestionIdentifier | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| PUT | `/question/activate/:questionid` | QuestionController.activate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| POST | `/question/create` | QuestionController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_question] |  |
| PUT | `/question/deactivate/:questionid` | QuestionController.deactivate | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| POST | `/question/search` | QuestionController.getallOR | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_question] |  |
| DELETE | `/question/tag/:questionid/:tag` | QuestionController.deleteTag | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| GET | `/question/tag/:questionid/:tag` | QuestionController.addTag | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_question] |  |
| POST | `/questiontag` | QuestionTagController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_questiontag] |  |
| DELETE | `/questiontag/:questiontagid` | QuestionTagController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_questiontag] |  |
| GET | `/questiontag/:questiontagid` | QuestionTagController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_questiontag] |  |
| PUT | `/questiontag/:questiontagid` | QuestionTagController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_questiontag] |  |
| POST | `/questiontag/create` | QuestionTagController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_questiontag] |  |
| GET | `/report/dashboard` | ReportController.getSchoolsReport | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_plus_reach] |  |
| GET | `/report/dashboard/country/:countryid` | ReportController.getCountryData | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_plus_reach] |  |
| GET | `/report/dashboard/school/:schoolname` | ReportController.getSchoolData | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_reach_school] |  |
| GET | `/report/disability` | ReportController.getStudentDisability | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_plus_reach, view_reach_school] |  |
| GET | `/report/gender` | ReportController.getStudentGender | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_plus_reach, view_reach_school] |  |
| GET | `/report/offlineonline` | ReportController.getStudentsOfflineOnline | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_plus_reach, view_reach_school] |  |
| POST | `/report/online/learner-progress` | ReportController.getOnlineLearnerProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[all of: view_online_report, view_student] |  |
| POST | `/report/online/student-awards` | ReportController.getOnlineStudentAwards | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_report] |  |
| POST | `/report/online/student-grade-progress` | ReportController.getOnlineStudentGradeProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_report] |  |
| POST | `/report/online/student-lesson-progress` | ReportController.getOnlineStudentLessonProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_report] |  |
| POST | `/report/online/student-level-progress` | ReportController.getOnlineStudentLevelProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_report] |  |
| POST | `/report/online/studentlastcompletedquiz` | ReportController.getOnlineStudentsLastProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_current_level] |  |
| POST | `/report/online/studentlastcompletedquiz/download` | ReportController.downloadOnlineCurrentLevel | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_current_level] |  |
| POST | `/report/online/studentlevelquiz/class` | ReportController.getClassLevelQuizOnline | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_student_level_quiz] |  |
| POST | `/report/online/studentlevelquiz/class/download` | ReportController.downloadOnlineClassLevelQuiz | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_student_level_quiz] |  |
| POST | `/report/online/studentlevelquiz/download` | ReportController.downloadOnlineStudentsLevelQuiz | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_student_level_quiz] |  |
| POST | `/report/online/studentprogress` | ReportController.getOnlineStudentsProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_quiz_score] |  |
| POST | `/report/online/studentprogress/class` | ReportController.getOnlineClassProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_quiz_score] |  |
| POST | `/report/online/studentprogress/class/download` | ReportController.downloadOnlineClassProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_quiz_score] |  |
| POST | `/report/online/studentprogress/download` | ReportController.downloadOnlineStudentsProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_quiz_score] |  |
| POST | `/report/online/studentstatus` | ReportController.getOnlineStudentStatus | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_active_status] |  |
| POST | `/report/online/studentstatus/download` | ReportController.downloadOnlineStudentsActivity | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_active_status] |  |
| POST | `/report/student-awards` | ReportController.getStudentAwards | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_report] |  |
| POST | `/report/student-grade-progress` | ReportController.getStudentGradeProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_report] |  |
| POST | `/report/student-lesson-progress` | ReportController.getStudentLessonProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_report] |  |
| POST | `/report/student-level-progress` | ReportController.getStudentLevelProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_report] |  |
| POST | `/report/studentlastcompletedquiz` | ReportController.getStudentsLastProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_current_level] |  |
| POST | `/report/studentlastcompletedquiz/download` | ReportController.downloadOfflineCurrentLevel | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_current_level] |  |
| POST | `/report/studentlevelquiz` | ReportController.getLevelQuiz | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_student_level_quiz] |  |
| POST | `/report/studentlevelquiz/class` | ReportController.getClassLevelQuiz | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_student_level_quiz] |  |
| POST | `/report/studentlevelquiz/class/download` | ReportController.downloadOfflineClassLevelQuizzes | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_student_level_quiz] |  |
| POST | `/report/studentlevelquiz/download` | ReportController.downloadOfflineStudentsLevelQuizzes | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_student_level_quiz] |  |
| POST | `/report/studentlevelquiz/online` | ReportController.getLevelQuizOnline | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_online_student_level_quiz] |  |
| POST | `/report/studentprogress` | ReportController.getStudentsProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_quiz_score] |  |
| POST | `/report/studentprogress/class` | ReportController.getClassProgress | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_quiz_score] |  |
| POST | `/report/studentprogress/class/download` | ReportController.downloadOfflineClassQuizzes | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_quiz_score] |  |
| POST | `/report/studentprogress/download` | ReportController.downloadOfflineStudentsQuizzes | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_offline_quiz_score] |  |
| POST | `/report/studentstatus` | ReportController.getStudentStatus | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_active_status] |  |
| POST | `/report/studentstatus/download` | ReportController.downloadStudentActivity | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_active_status] |  |
| GET | `/report/studentusage` | ReportController.getStudentUsage | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_impact] |  |
| POST | `/report/syncrecords` | ReportController.getSyncRecords | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_sync_record] |  |
| POST | `/report/techdowntime` | ReportController.getFeedbackTechDowntime | owned | yes | `src/modules/report-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_tech_downtime] |  |
| GET | `/roles` | RolePermissionController.getAllRoles | global | yes |  |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_role] |  |
| POST | `/roles` | RolePermissionController.getall | global | yes |  |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_role] |  |
| DELETE | `/roles/:roleid` | RolePermissionController.delete | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[delete_role] | Must be restricted to platform users: roles and permissions are global. |
| GET | `/roles/:roleid` | RolePermissionController.get | global | yes |  |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_role] |  |
| PUT | `/roles/:roleid` | RolePermissionController.update | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[update_role] | Must be restricted to platform users: roles and permissions are global. |
| POST | `/roles/create` | RolePermissionController.create | platform | yes |  |  |  | AccessGuard(ACCESS), PlatformGuard, CheckPermissionsGuard[create_role] | Must be restricted to platform users: roles and permissions are global. |
| GET | `/roles/node/permissions` | RolePermissionController.getPermsNode | global | yes |  |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_role] |  |
| GET | `/roles/permissions` | RolePermissionController.getPerms | global | yes |  |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_role] |  |
| POST | `/roles/user-bind-role` | RolePermissionController.binduserrole | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_user] | Staff-account administration within the caller's organisation. Super Admin may not be bound to a user who has an organisation. |
| GET | `/school-contribute/all` | SchoolContributeController.getSchool | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| POST | `/school-contribute/create` | SchoolContributeController.createSchoolContribute | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_fees_collection] |  |
| DELETE | `/school-contribute/deleteschoolcontribute/:schoolid` | SchoolContributeController.delete | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_fees_collection] |  |
| DELETE | `/school-contribute/deleteschoolcontributeid/:schoolcontributeid` | SchoolContributeController.deleteschoolcontribute | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_fees_collection] |  |
| GET | `/school-contribute/getallschoolcontribute` | SchoolContributeController.getSchoolContribute | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| POST | `/school-contribute/getallschoolcontribute/:schoolid` | SchoolContributeController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| GET | `/school-contribute/getallschooldashboard` | SchoolContributeController.getAllSchoolsReport | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| GET | `/school-contribute/getschoolcontribute/:schoolid` | SchoolContributeController.getSchoolsName | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| GET | `/school-contribute/getschooldashboard/schoolcontributeid/:schoolcontributeid` | SchoolContributeController.getSchoolsContributeId | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| GET | `/school-contribute/getschooldashboardid/:schoolid` | SchoolContributeController.getSchoolsReport | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| POST | `/school-contribute/report/download` | SchoolContributeController.downloadOfflineClassLevelQuizzes | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school_contribution] |  |
| PUT | `/school-contribute/updateschooldashboard/:schoolcontributeid` | SchoolContributeController.updateschoolcontribute | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_fees_collection] |  |
| PUT | `/school-contribute/updateschoolname/:schoolid` | SchoolContributeController.update | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_fees_collection] |  |
| GET | `/school` | SchoolController.getAllSchools | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) |  |
| POST | `/school` | SchoolController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school] |  |
| DELETE | `/school/:schoolid` | SchoolController.delete | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_school] |  |
| GET | `/school/:schoolid` | SchoolController.get | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school] |  |
| GET | `/school/:schoolid/curriculums` | SchoolController.getCurriculums | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school] |  |
| GET | `/school/all` | SchoolController.getAllSchoolsWithFilter | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school] |  |
| GET | `/school/branding` | SchoolController.getBranding | public | n/a |  |  |  | none | Deliberately published before sign-in: returns only the theme and branding of the named school. |
| GET | `/school/country/:countryid` | SchoolController.getSchool | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) |  |
| GET | `/school/country/:countryid/curriculum/:curriculumid` | SchoolController.getSchoolCurriculum | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) |  |
| POST | `/school/create` | SchoolController.createschool | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_school] |  |
| GET | `/school/curriculumid` | SchoolController.getSchoolsCurriculum | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_school] |  |
| PUT | `/school/labels/:schoolid` | SchoolController.updatelabels | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_school] |  |
| PUT | `/school/update/:schoolid` | SchoolController.update | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), AccessGuard(ACCESS), CheckPermissionsGuard[update_school] |  |
| POST | `/standard` | StandardController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_standard] |  |
| DELETE | `/standard/:standardid` | StandardController.delete | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_standard] |  |
| GET | `/standard/:standardid` | StandardController.get | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_standard] |  |
| PUT | `/standard/:standardid` | StandardController.update | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_standard] |  |
| GET | `/standard/all` | StandardController.getAllSchoolsWithFilter | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher) |  |
| POST | `/standard/create` | StandardController.create | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_standard] |  |
| POST | `/standard/migrate-standardid` | StandardController.migrateStandards | platform | yes |  |  |  | AccessGuard(ACCESS, Role.superadmin), PlatformGuard | One-off migration across all organisations; platform only. |
| POST | `/standard/remove-standardid` | StandardController.removeStandards | platform | yes |  |  |  | AccessGuard(ACCESS, Role.superadmin), PlatformGuard | One-off migration across all organisations; platform only. |
| GET | `/standard/school/:schoolid` | StandardController.getSchoolid | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_standard] |  |
| POST | `/student` | StudentController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| DELETE | `/student/:schooluserid` | StudentController.deleteuser | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[delete_student] |  |
| GET | `/student/:schooluserid/details` | StudentController.getDetails | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] | The account must be a learner of the caller's schools. |
| PUT | `/student/:schooluserid/details` | StudentController.editDetails | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[update_student] | The account must be a learner of the caller's schools, the class one of that school's; only this account is pushed. |
| PUT | `/student/:schooluserid/disabled` | StudentController.setDisabled | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[update_student] | The account must be a learner of the caller's schools; only this account is pushed. |
| PUT | `/student/:schooluserid/password` | StudentController.resetPassword | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[update_student] | The account must be a learner of the caller's schools; only this account is pushed. |
| POST | `/student/:schooluserid/remove` | StudentController.removeUnused | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[delete_student] | The account must be a learner of the caller's schools; the learning server is asked first and only this account is removed. |
| PUT | `/student/:schooluserid/school` | StudentController.moveToSchool | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[update_student] | The account must be a learner of the caller's schools and the new school one of the learner's own organisation, the class one of the new school's; only this account is pushed. |
| GET | `/student/:studentid` | StudentController.getuser | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| GET | `/student/all` | StudentController.getAllStudents | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| POST | `/student/create` | StudentController.createall | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) | The optional cloud push must send only the learners created by this call. |
| GET | `/student/download-students` | StudentController.sync | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) |  |
| POST | `/student/migrate-standardid` | StudentController.migrateStandards | platform | yes |  |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.superadmin), PlatformGuard | One-off migration across all organisations; platform only. |
| POST | `/student/migrate-subject-curriculum` | StudentController.migrateSubjectCurriculum | platform | yes |  |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.superadmin), PlatformGuard | One-off migration across all organisations; platform only. |
| POST | `/student/one` | StudentController.createOne | owned | yes | `src/modules/students/student-add-one.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.superadmin, Role.admin, Role.organisationadmin) | The school and the class must be the caller's; only the new account is pushed. |
| GET | `/student/stats/:studentid` | StudentController.getstudentstats | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| GET | `/student/stats/:studentid/level` | StudentController.getstudentlevelstats | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| GET | `/student/stats/:studentid/practice` | StudentController.getstudentpracticestats | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| GET | `/student/stats/:studentid/quiz` | StudentController.getstudentquizstats | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS), CheckPermissionsGuard[view_student] |  |
| PUT | `/student/update` | StudentController.updateStudents | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) |  |
| GET | `/student/username-available` | StudentController.usernameAvailable | owned | yes | `src/modules/students/student-add-one.spec.ts` |  |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin), AccessGuard(ACCESS, Role.superadmin, Role.admin, Role.organisationadmin), ThrottlerGuard | The username check answers only whether a name is free. |
| POST | `/subject` | SubjectController.getall | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_subject] |  |
| DELETE | `/subject/:subjectid` | SubjectController.delete | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_subject] |  |
| GET | `/subject/:subjectid` | SubjectController.get | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_subject] |  |
| PUT | `/subject/:subjectid` | SubjectController.update | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_subject] |  |
| POST | `/subject/create` | SubjectController.create | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_subject] |  |
| POST | `/sync/cloud` | SyncController.synconline | owned | yes | `src/modules/sync/sync-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[sync_content] | Re-pushes one organisation's PUBLISHED set (format 3; the same payload as GET sync/content, so a draft edit is never in it, and an organisation with no published curriculum pushes empty content and the student marks its curricula deleted: run `npm run publish:initial` first) with the organisation named in the request header. A publish, a retire and the delete of a published curriculum already push it by themselves; this is for an Admin or Organisation Admin of the organisation (or the platform, acting as it or naming it) to push it again after one of those pushes failed, or for an organisation with no publisher. Needs the `sync_content` permission. A platform user who is not acting as an organisation must name the organisation. A request that sends a format is refused (400): format 2 is retired. |
| POST | `/sync/cloud/:schoolname/students` | SyncController.synconlineschool | owned | yes | `src/modules/sync/sync-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[sync_students] | Pushes only the learners of one school of the caller's organisation, with that school's organisation named in the request header. Needs the `sync_students` permission. |
| POST | `/sync/cloud/:schoolname/teachers` | SyncController.synconlineschoolteachers | owned | yes | `src/modules/sync/sync-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[sync_students] | Pushes only the teachers of one school of the caller's organisation, with that school's organisation named in the request header. Needs the `sync_students` permission. |
| GET | `/sync/content` | SyncController.syncContent | owned | yes | `src/modules/sync/sync-scope.leak.spec.ts` |  | yes | AccessGuard(ACCESS) | One organisation's PUBLISHED content (format 3): the latest publication of each of its published curricula, merged, with its live schools, standards, subjects and countries; a draft edit never reaches it, and neither does a curriculum that is unpublished, retired or deleted. An organisation with no published curriculum gets the live tables and empty content, so the student marks its curricula deleted: run `npm run publish:initial` first. A platform user who is not acting as an organisation must name the organisation. A request that sends a format is refused (400): format 2 is retired. School-user tokens pass the guards but @Org() answers 401. |
| POST | `/teacher` | TeacherController.getall | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_teacher] |  |
| DELETE | `/teacher/:schooluserid` | TeacherController.deleteuser | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_teacher] |  |
| PUT | `/teacher/:schooluserid/disabled` | TeacherController.setDisabled | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_teacher] | The account must be a teacher of the caller's schools; only this account is pushed. |
| PUT | `/teacher/:schooluserid/password` | TeacherController.resetPassword | owned | yes | `src/modules/people-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_teacher] | The account must be a teacher of the caller's schools; only this account is pushed. |
| POST | `/teacher/create` | TeacherController.createall | owned | yes | `src/modules/people-scope.leak.spec.ts` | yes |  | AccessGuard(ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin) | The optional cloud push must send only the teachers created by this call. |
| POST | `/teacher/one` | TeacherController.createOne | owned | yes | `src/modules/teachers/teacher-add-one.spec.ts` |  |  | AccessGuard(ACCESS, Role.superadmin, Role.admin, Role.organisationadmin) | The school must be the caller's; only the new account is pushed. |
| GET | `/translations/:tablename/:rowid` | TranslationsController.list | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_curriculum, view_grade, view_level, view_lesson, view_lessonlearning, view_lessonpractice, view_lessonquiz, view_question] |  |
| PUT | `/translations/:tablename/:rowid` | TranslationsController.put | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum, update_grade, update_level, update_lesson, update_lessonlearning, update_lessonpractice, update_lessonquiz, update_question] |  |
| DELETE | `/translations/:tablename/:rowid/:language` | TranslationsController.remove | owned | yes | `src/modules/content-scope.leak.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_curriculum, update_grade, update_level, update_lesson, update_lessonlearning, update_lessonpractice, update_lessonquiz, update_question] |  |
| POST | `/user` | UserController.getall | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_user] |  |
| DELETE | `/user/:lmsuserid` | UserController.deleteuser | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[delete_user] |  |
| GET | `/user/:lmsuserid` | UserController.get | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[view_user] |  |
| PUT | `/user/:lmsuserid` | UserController.update | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[update_user] |  |
| POST | `/user/create` | UserController.create | owned | yes | `src/modules/user/user.organisation-scope.spec.ts` |  |  | AccessGuard(ACCESS), CheckPermissionsGuard[create_user] | The account is created in the caller's organisation; only a platform caller chooses one. |
