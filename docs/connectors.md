# Connectors: technical reference

Written 2026-12-23. This is the reference for the mock connectors and, later, the real ones. All people, companies, ids and messages in the samples are invented.

How to read the marks:

- **[doc]** the shape or number was read in the vendor's own current documentation or API description on 2026-12-23.
- **[seen]** the field is well known from real responses but was not found in the page we read. Safe to include in a mock, not safe to rely on.
- **[open]** not verified. Do not build on it without checking.

## 1. Read this first: may the data be used for training at all?

**The vendors' official MCP servers are in section 12** (added 2026-12-23), with the table of what is usable today.

**This section decides how each connector may work. It is not legal advice.** It quotes the vendors' published terms as read on 2026-12-23. A customer's signed contract can say something else and then wins. Every row marked "lawyer" needs one before we ship a live connector.

*2026-12-28: the statements on training for Slack, Zendesk and Gmail were removed because the owner said they are incorrect. For these three this file now says nothing on training, neither yes nor no.*

Two situations must be kept apart, because most of the terms treat them differently:

- **A. Vendor app.** We offer one product to several customers and it reads their data through the vendor's API. We are bound by the vendor's developer terms.
- **B. Customer's own data.** The customer pulls its own data with its own internal app or the vendor's export function and gives us the files, or runs our software itself on its own machine.

| System | A. Our app reads the API and the data trains a model | B. The customer's own export or internal app | Default for the product |
| --- | --- | --- | --- |
| **Slack** | Bulk export is forbidden | That rule is addressed to providers of apps for other organisations. An export made by the customer is a different route | Live, targeted reads through Slack's API or MCP server, as the customer's internal app. Search results only on screen, never stored |
| **Zendesk** | Bulk export apps and lasting copies are forbidden | Only the review requirement is waived for internal use, not clearly the data rules | Live, targeted reads through the REST API; the MCP server once the customer is enrolled |
| **Google Workspace (Gmail)** | Permanent copies are forbidden | The new AI Tools Addendum binds whoever uses or authorises an access tool. Its internal-use exception covers the MCP duty only | Live, targeted reads through Google's official MCP server. Route to examine: the administrator's own Data Export |
| **SAP S/4HANA** | No clause on training. **Large-scale extraction and AI agents that choose their own API calls are forbidden** outside the routes SAP endorses. Binds customers too | Same policy. For agents SAP endorses its MCP Gateway in Integration Suite | Live, targeted reads. With the customer's SAP MCP Gateway the agent may call the listed read tools. **Without it the agent only writes the request, a person approves it, and a fixed connector job runs it.** Training: held until a basis is recorded, although no clause forbids it |
| **Salesforce** | No ban on training found. Needs the **ISV Partner Program**, and **explicit, specific consent** of the customer to build a database, or to derive anything across customers. AI agents must follow a separate protocol | Allowed "for Customer's own benefit"; a third party may build "a unique application solely for Customers benefit" | Live, targeted reads through the hosted MCP server or REST. Training: allowed once the customer's explicit, specific consent is recorded |
| **Microsoft Graph** | No clause on training. **No copies or databases "except as necessary to enable an intended usage scenario"**; consent needed, and again if the use changes | An app the customer registers itself is still under these terms | Live, targeted reads. Work IQ (Microsoft's MCP server) for looking, Graph for fetching, until a lawyer has read the "migrating data" clause (12.5). Training: held until a consent naming training is recorded |
| **Workday** | Public site terms only say the APIs may not be used without a separate agreement. **That agreement is not public, so the answer is unknown** | Customer owns its content; its contractors can be "Authorized Parties" | Live, targeted reads through the official API, after someone has read the customer's contract. **Training: held** until a basis is recorded |

In every row the customer's own export stays as a second route. "Held" means: connecting, exploring and choosing records work, and the export of a training file or the freezing of a benchmark stops with a plain explanation until the rights record says who allowed that use and on what basis. A benchmark starts as `held` for Salesforce and as `unknown` for the others, Gmail aside; `unknown` stops it in the same way. The table of starting states is in `governance.md`, section 2.

### Limits about volume, and limits about purpose

Our agents read a few records at a time to find the relevant ones. That settles the first column. **It does not settle the second: a clause about training applies to one record as much as to a million.**

| System | About volume or method: small, targeted reads satisfy it | About purpose or keeping: small reads do not change it |
| --- | --- | --- |
| **Slack** | "bulk export Slack message and file data" (B). "scraping for data unrelated to user queries", as long as a person asked the question | No "persistent copies, archives, indexes, or long-term data stores". |
| **Zendesk** | "bulk export of API Data" (3.6 iv). "scraping for data unrelated to individual user queries" (3.6 v) | No "persistent copies, archives, indexes, or long-term data stores" (3.6 v) |
| **Google (Gmail)** | "Scrape or perform systematic probing [...] beyond what is required for a user-authorized task" (addendum 2 e). Request quotas | No "permanent copies" (policy). Nothing kept after disconnecting (2 d) |
| **SAP S/4HANA** | "systematic and/or large-scale data extraction or replication" (2.2.2 b); no number given | Nothing on training. But 2.2.2 (a) is about **who plans the calls**, an AI system or a fixed program, not about how many. SAP's MCP Gateway is an endorsed route for agents (12.7) |
| **Salesforce** | "scrape". API quotas | "build databases or create non-transient copies" needs "explicit, specific consent" (3.5). No patterns across customers without consent. Nothing on training |
| **Microsoft Graph** | "more than the minimum amount of data" (3 b) | Copies only "as necessary to enable an intended usage scenario" (3 b). New consent if the use changes (5). Through Work IQ also: no "migrating data" to a non-Microsoft product. Nothing on training |
| **Workday** | Not known, the API terms are not public | Not known, the API terms are not public |

*Lawyer, for all rows:* is a project dataset a "persistent copy"? We keep the chosen records with the project so that a benchmark can be repeated and a deletion can be followed up. That is exactly the kind of copy several clauses name. Fetching less makes it smaller and does not make it something else.

### What this means for the design

1. **The live route comes first, the export second.** The agent explores through the vendor's official MCP server or API (section 12) (objects, fields, counts, a few samples), proposes a scope in plain words with the count and the reason, a person approves it, and only those records are fetched. Parsers for the Slack, Zendesk and mailbox exports remain as a second route with the same record schema.
2. **A connection has a `rights` record** (see `governance.md`): terms URL, hash of the terms text, date read, who authorised it and on what basis. **Exploring, benchmarking and training are three separate permissions**, each `allowed`, `held` or `unknown`. A use that is `held` or `unknown` keeps the record out of that benchmark version or training export, with an explanation. It does not stop connecting, exploring or reviewing.
3. **Consent text must say training**, name the data types, the model, where it is trained and that the model cannot simply forget. "Connect your account" is not consent to train.
4. **One customer, one model.** Nothing learned from one customer's connector data may reach another customer. Slack, Zendesk and Salesforce all say so in their own way.
5. **Do not hand customers a ready-made app manifest to get around the rules.** Slack names that case (below).
6. **Exploring and fetching are two steps with two programs.** The agent explores with the listed read tools. After a person has approved the scope, a fixed job fetches the records by id or filter. On SAP without the MCP Gateway the agent does not explore live either: it writes a request as data (object, filters, fields, limit), a person approves it and the job runs it. On Workday the job must use REST, because Workday forbids fixed integrations on its MCP tools (12.6).
7. **Choosing records can bias the dataset.** Store for each selection: matched, taken, left out, and compare the taken records with the whole on outcome, product, period and region. Slack gives no total, so say "found so far" there.
8. **Fetch little, keep it with the project, and be able to delete it** when it is deleted at the source or the customer disconnects.
9. For the mock version none of this blocks us, because no vendor API is called. The interface should still show the rule for each system, since the owner will demo it.

### The clauses

**Slack.** Slack API Terms of Service, effective 2025-10-10. <https://slack.com/terms-of-service/api>

> "As the provider of an Application offered for use outside your organization, you may not: [...] (B) bulk export Slack message and file data except where expressly allowed by an additional agreement, such as by Applications using the Discovery API for approved security and compliance use cases; or (C) use data collected from one organization to directly benefit a different organization or any third party."

- *Binds:* us, as provider of an app used outside our own organisation. The sentence does not address a company that uses its own data through its own internal app.
- *The template trap:* Slack's notice of 2025-05-29 counts as commercial distribution also apps that "provide a customer instructions for a templated custom app that connects to your product" (<https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps>). The terms do say the distribution limits "do not apply if your Application and any products or services connected to it were created for use only by a single third party".
- *Permitted route to examine:* the customer's own export (JSON). Owners and admins can export public channels; private channels and direct messages need a plan of Business+ or higher, an application and approval (<https://slack.com/help/articles/201658943-Export-your-workspace-data>).
- *Lawyer:* whether data from an official export is still "API Data"; whether running our software on the customer's own machine makes it the customer's app.

**Zendesk.** Zendesk Developer Terms, effective 2025-08-12. <https://www.zendesk.com/company/agreements-and-terms/zendesk-developer-terms/> The page refuses plain downloads, so these are excerpts read through a fetch tool, not a full copy. Section 3.6 lists what the licensee agrees to, among others to use API Data only for the customer it belongs to and not for other purposes, and:

> "not directly or indirectly use the APIs to develop Applications that allow bulk export of API Data;" (3.6 iv)

> "not create persistent copies, archives, indexes, or long-term data stores using API Data, engage in background data collection, or engage in scraping for data unrelated to individual user queries;" (3.6 v)

- *Binds:* the "Licensee", which is "the party accessing or using the APIs, or making the APIs available to any third party". That covers us, and on its face also a customer using the API itself. "API Data" expressly includes the customer's own Service Data.
- *Internal use:* section 2.1 excepts a licensee that "is a Customer and using the APIs exclusively for its own internal use (and not for the benefit of any other Customer or third party)", but only from the duty to submit the app for review. We found no such exception in 3.6.
- *Permitted route to examine:* the account's own export (JSON, CSV or XML from Admin Center), off by default and enabled for the account owner by Zendesk support, on Support Professional or Suite Growth and higher (<https://support.zendesk.com/hc/en-us/articles/4408886165402>).
- *Lawyer:* the ban on lasting copies, because a versioned dataset is one.

**Google Workspace (Gmail).** Workspace API User Data and Developer Policy, last updated 2026-09-03. <https://developers.google.com/workspace/workspace-api-user-data-developer-policy> Under "Limited use of user data", for data from sensitive and restricted scopes:

> "Remember, our Terms of Service prohibits the scraping, building databases [...], or otherwise creating permanent copies of Google User data."

- *Binds:* the developer whose app requests access.
- *Also:* humans may not read user data without documented agreement "to view specific messages". Our review screen shows messages to a person, so the consent must cover it.
- **New from 2027-02-01: Workspace AI Tools Addendum**, last modified 2026-12-21 (<https://workspace.google.com/terms/ai-tools>). External AI agents must use Google's MCP servers or its command-line tool. Details in 12.4.
- *Permitted route to examine:* the administrator's own Data Export of the organisation (<https://knowledge.workspace.google.com/admin/migrate/export-all-your-organizations-data>), which does not go through an API app.
- *Lawyer:* whether an administrator's own export falls outside both texts. The addendum's internal-use exception is written for the duty to use MCP.

**SAP.** SAP API Policy v.4.2026a. <https://help.sap.com/doc/sap-api-policy/latest/en-US/API_Policy_latest.pdf> SAP states it was published on 2026-04-27. Section 2.2.2:

> "Except through and within the limits of SAP-endorsed architectures, data services, or service-specific pathways expressly identified and intended for such purposes, SAP prohibits API use for: (a) interaction or integration with (semi-) autonomous or generative AI systems that plan, select, or execute sequences of API calls, and (b) scraping, harvesting, or systematic and/or large-scale data extraction or replication."

- *Binds:* "any party who has licensed an SAP application" and partner applications (FAQ v1.3, June 2026, question 4: <https://d.dam.sap.com/x/UL9AiqH/SAP_API_Policy_FAQ_v1.3_June.pdf>). So the customer is bound even with its own internal tool, and question 14 says the policy applies whatever tool makes the call. SAP adds that the FAQ is not part of any contract.
- *Nothing about training models* was found in the policy or the FAQ.
- *Permitted routes named by SAP* (questions 13, 38, 40, 41): published APIs for their documented purpose; for large volumes SAP Business Data Cloud, SLT, analytical CDS views and OData V4 analytical services. Fixed call sequences without AI planning are outside 2.2.2. "The target platform consuming the data [...] is customer choice." SAP does not judge individual third-party tools (question 55).
- *Lawyer:* where "large-scale" begins. The policy gives no number.

**Salesforce.** Two documents. For us: Salesforce APIs License and Terms of Service, last updated 2026-07-20. <https://www.salesforce.com/company/legal/sfdc-api-terms-of-service/>

> "You may only do the following if You receive explicit, specific consent from the Customer to do so: scrape, build databases or create non-transient copies of Customer's data obtained from the SFDC APIs; use, re-use, sell, lease, share, create profiles from, or monetize Customers' data from the SFDC APIs for Your own benefit, or the benefit or any third party [...]; or use a Customer's data from the SFDC API to derive shared or cross-customer benchmarks, profiles, or other predictive patterns [...]" (3.5)

> "You will not: engage in Commercial Use of the SFDC APIs unless You are doing so via an application or solution enrolled in the ISV Partner Program" (3.2)

For the customer: "Customer Rights and Responsibilities for Use of Salesforce APIs", copyright 2026, no date in the file. <https://www.salesforce.com/en-us/wp-content/uploads/sites/4/documents/legal/Agreements/sfdc-api-license-and-terms-of-service.pdf>

> "Customer may allow third parties the right to use the SFDC APIs on Customer's behalf, to work entirely within the Customer's Services, or to build a unique application solely for Customers benefit [...]. However, any other third party access to SFDC APIs, such as to develop, test, support, integrate with, or offer a non-SFDC Application provided to other Customers, is subject to the API Terms of Service as a Developer." (5)

- *Binds:* we are a "Developer", because our app is available to other parties. The customer is bound by the second document for its own use.
- *Nothing about training models* was found in either document. Section 3.4 asks for authorisation, least data, a way to revoke and deletion on request.
- *AI agents* must follow the Agent Integration Protocols, last updated 2026-06-30 (<https://developer.salesforce.com/salesforce-agent-integration-protocols>): own identity, no masking, least data, and agent-specific APIs such as MCP where they exist.
- *Lawyer:* whether our product "substantially replicates the core functionality of, or provides a substitute for, any SFDC Service" (3.2), since Salesforce sells model building too.

**Microsoft Graph.** Microsoft APIs Terms of Use, last updated October 2025. <https://learn.microsoft.com/en-us/legal/microsoft-apis/terms-of-use>

> "You may NOT: [...] Scrape, build databases or otherwise create copies of any data accessed or obtained using the Microsoft APIs, except as necessary to enable an intended usage scenario for your Application; Request from the Microsoft APIs more than the minimum amount of data [...]" (3 b)

> "obtain all necessary consents before processing data and obtain additional consent if the processing changes" and "implement proper retention and deletion policies, including deleting all data when your user abandons your Application, uninstalls your Application, closes its account with you" (5)

- *Binds:* whoever registers the application. The text makes no separate rule for an internal app.
- *Nothing about training models* was found.
- *Lawyer:* does "delete all data" on uninstall reach datasets and trained models? We should be able to delete the raw copies and datasets in any case.

**Workday.** Workday Online Terms of Service, last updated 2026-08-13, supplemental terms, section 4. <https://www.workday.com/en-us/legal/site-terms.html>

> "you may not use any Workday APIs without authorization under a separate agreement with Workday (the "Workday API Terms")."

- *The Workday API Terms were not found in public.* The developer portal shows its terms only inside a script-driven page.
- *Customer side:* the Universal Main Subscription Agreement says "Customer owns all right, title and interest to its Customer Content" and counts as "Authorized Parties" third-party providers whom the customer allows to receive content, including "by system integration or other data exchange process" (<https://www.workday.com/en-us/legal/universal-contract-terms-and-conditions/umsa/americas.html>, copyright 2026, no version date on the page). The current Partner Program Terms contain no clause on training models with customer content.
- *Permitted route to examine:* a report the customer runs and downloads itself.
- *Lawyer:* always. HR data also brings employment, works council and data protection law, whatever Workday allows.

**All seven.** A vendor's permission does not settle privacy law. Personal data in tickets, chats, email and HR records needs its own legal basis for training.

## 2. Rules that hold for every connector

1. **Store the raw response.** Save the exact bytes of each API response, hash them, and point every dataset record at that hash. See `governance.md`, provenance section.
2. **Upsert by source id, never append.** Every incremental method below can return the same record twice.
3. **A deletion in the source must reach us.** Each vendor signals deletion in a different way, and three of them (Salesforce, Gmail, Outlook) forget deletions after a while. If the sync gap is longer than that window, do a full id comparison instead of trusting the cursor.
4. **Carry permissions with the record.** Keep who could see it (channel privacy, public or internal comment, mailbox owner, record owner). A model trained on a private record will repeat it to people who could not open it.
5. **Labels arrive late.** A satisfaction score or a reopen comes days after the ticket is solved. Wait for a settling period (we suggest 14 days after close) before a ticket is used as a labelled example, and store the date the label was read.
6. **Separate the label from the input.** The outcome fields listed below must not be in the text the model sees. Tags are a common leak: a tag such as `warranty_approved` gives the answer away.

Timestamp formats differ, and mocks usually get this wrong:

| System | Example | Type |
| --- | --- | --- |
| Salesforce REST | `2026-11-02T08:14:07.000+0000` | string, milliseconds, offset without a colon [doc] |
| Zendesk Support | `2026-11-02T08:14:07Z` | string, no milliseconds [doc] |
| Zendesk incremental export | `1793869212` | integer, Unix seconds (`generated_timestamp`, `end_time`) [doc] |
| Zendesk survey responses (new CSAT) | `2026-11-05T09:02:51.000Z` | string, milliseconds [doc] |
| Slack message | `"1793611267.204519"` | **string**, seconds with six decimals, also the message id inside a channel [doc] |
| Slack channel `updated` | `1723130875818` | integer, milliseconds [doc] |
| Slack user `updated` | `1793600000` | integer, seconds [doc] |
| Gmail `internalDate` | `"1793607232000"` | **string**, milliseconds [doc] |
| Microsoft Graph | `2026-11-02T08:13:59Z` | string, always UTC [doc] |
| Workday REST | `2026-10-28T07:41:09.000Z` for a moment, `2026-11-02` for a day | string [doc]. Fields named `formatted...` are display text in the reader's language: never parse them |
| SAP OData V2 day | `/Date(1793577600000)/` | string, milliseconds inside [doc: [OData V2 JSON](https://www.odata.org/documentation/odata-version-2-0/json-format/)] |
| SAP OData V2 moment | `/Date(1793611267000+0000)/` | string, offset in **minutes** after the sign [doc] |
| SAP supplier invoice last change | `20261105143210512000` | string in a field of its own, `YYYYMMDDhhmmssmmmuuun` [doc: service metadata] |
| SAP OData V4 | `2026-11-02` and `2026-11-03T10:15:12.480921Z` | string [doc: service metadata types] |

## 3. Salesforce

Current API version in the docs: **v68.0** [doc]. The docs site refuses ordinary fetches (HTTP 403), but Salesforce publishes markdown copies for tools, listed in <https://developer.salesforce.com/docs/llms.txt>. The links below use those copies.

### Authentication

OAuth 2.0. Send `Authorization: Bearer <token>` to the customer's own host, `https://MyDomainName.my.salesforce.com`. Since Spring '26 new **connected apps can no longer be created** without Salesforce Support; use an **external client app** [doc]. An app can also require DPoP, which changes the header to `Authorization: DPoP <token>` plus a signed `DPoP` header per request [doc].
Source: <https://developer.salesforce.com/docs/platform/api-rest/guide/intro-oauth-and-connected-apps.md>



### Objects worth collecting

| Object | Why | Reference |
| --- | --- | --- |
| Case | the problem and the outcome | [object-case](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-case.md) |
| CaseComment | agent reasoning (`IsPublished` false means internal) | [object-casecomment](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-casecomment.md) |
| CaseHistory | who changed what, reassignment, escalation | [object-casehistory](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-casehistory.md) |
| EmailMessage | the real customer conversation; most orgs with Email-to-Case have little in CaseComment | [object-emailmessage](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-emailmessage.md) |
| ProcessInstance and ProcessInstanceStep | approvals and rejections with written reasons | [object-processinstance](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-processinstance.md), [step](https://developer.salesforce.com/docs/platform/object-reference/references/standard-objects/object-processinstancestep.md) |

### Response: Case with comments and history

`GET /services/data/v68.0/query/?q=<SOQL>` with

```sql
SELECT Id, CaseNumber, AccountId, ContactId, RecordTypeId, ParentId, Subject, Description, Status, IsClosed,
  IsEscalated, Priority, Origin, Reason, Type, OwnerId, SuppliedName, SuppliedEmail, SuppliedPhone, SuppliedCompany,
  ContactEmail, ContactPhone, Language, MasterRecordId, CreatedDate, ClosedDate, LastModifiedDate, SystemModstamp, IsDeleted,
  Account.Name, Owner.Name,
  (SELECT Id, ParentId, CommentBody, IsPublished, CreatedById, CreatedDate FROM CaseComments),
  (SELECT Id, CaseId, Field, OldValue, NewValue, CreatedById, CreatedDate FROM Histories),
  (SELECT Id FROM EmailMessages)
FROM Case
WHERE SystemModstamp > 2026-11-01T00:00:00Z
ORDER BY SystemModstamp, Id
```

```json
{
  "totalSize": 1284,
  "done": false,
  "nextRecordsUrl": "/services/data/v68.0/query/01gHs00000Rb3kTIAR-500",
  "records": [
    {
      "attributes": {
        "type": "Case",
        "url": "/services/data/v68.0/sobjects/Case/500Hs00001kTq2WIAS"
      },
      "Id": "500Hs00001kTq2WIAS",
      "CaseNumber": "00048213",
      "AccountId": "001Hs00002bLm4XIAS",
      "ContactId": "003Hs00003cNp7YIAS",
      "RecordTypeId": "012Hs000001PvKLIA0",
      "ParentId": null,
      "Subject": "Kettle K-200 trips the breaker after descaling",
      "Description": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142.",
      "Status": "Closed",
      "IsClosed": true,
      "IsEscalated": true,
      "Priority": "High",
      "Origin": "Email",
      "Reason": "Equipment Complexity",
      "Type": "Electrical",
      "OwnerId": "005Hs000009QaDEIA0",
      "SuppliedName": "Odalys Brenquist",
      "SuppliedEmail": "odalys.brenquist@example.com",
      "SuppliedPhone": null,
      "SuppliedCompany": null,
      "ContactEmail": "odalys.brenquist@example.com",
      "ContactPhone": "+1 202 555 0142",
      "Language": null,
      "MasterRecordId": null,
      "CreatedDate": "2026-11-02T08:14:07.000+0000",
      "ClosedDate": "2026-11-04T15:40:31.000+0000",
      "LastModifiedDate": "2026-11-04T15:40:31.000+0000",
      "SystemModstamp": "2026-11-04T15:40:33.000+0000",
      "IsDeleted": false,
      "Account": {
        "attributes": {
          "type": "Account",
          "url": "/services/data/v68.0/sobjects/Account/001Hs00002bLm4XIAS"
        },
        "Name": "Tamsin Row Guesthouse"
      },
      "Owner": {
        "attributes": {
          "type": "User",
          "url": "/services/data/v68.0/sobjects/User/005Hs000009QaDEIA0"
        },
        "Name": "Ivo Haldane"
      },
      "CaseComments": {
        "totalSize": 2,
        "done": true,
        "records": [
          {
            "attributes": {
              "type": "CaseComment",
              "url": "/services/data/v68.0/sobjects/CaseComment/00aHs000003VdQeIAK"
            },
            "Id": "00aHs000003VdQeIAK",
            "ParentId": "500Hs00001kTq2WIAS",
            "CommentBody": "Asked for a photo of the base plate. Limescale solution may have reached the contacts.",
            "IsPublished": false,
            "CreatedById": "005Hs000009QaBCIA0",
            "CreatedDate": "2026-11-02T09:02:44.000+0000"
          },
          {
            "attributes": {
              "type": "CaseComment",
              "url": "/services/data/v68.0/sobjects/CaseComment/00aHs000003VdXpIAK"
            },
            "Id": "00aHs000003VdXpIAK",
            "ParentId": "500Hs00001kTq2WIAS",
            "CommentBody": "Replacement base RB-210 shipped under warranty.",
            "IsPublished": true,
            "CreatedById": "005Hs000009QaDEIA0",
            "CreatedDate": "2026-11-04T15:38:10.000+0000"
          }
        ]
      },
      "Histories": {
        "totalSize": 4,
        "done": true,
        "records": [
          {
            "attributes": {
              "type": "CaseHistory",
              "url": "/services/data/v68.0/sobjects/CaseHistory/017Hs00004XaBcDIAV"
            },
            "Id": "017Hs00004XaBcDIAV",
            "CaseId": "500Hs00001kTq2WIAS",
            "Field": "created",
            "OldValue": null,
            "NewValue": null,
            "CreatedById": "005Hs000009QaBCIA0",
            "CreatedDate": "2026-11-02T08:14:07.000+0000"
          },
          {
            "attributes": {
              "type": "CaseHistory",
              "url": "/services/data/v68.0/sobjects/CaseHistory/017Hs00004XaBfGIAV"
            },
            "Id": "017Hs00004XaBfGIAV",
            "CaseId": "500Hs00001kTq2WIAS",
            "Field": "Owner",
            "OldValue": "Tier 1 Support",
            "NewValue": "Ivo Haldane",
            "CreatedById": "005Hs000009QaBCIA0",
            "CreatedDate": "2026-11-02T11:20:19.000+0000"
          },
          {
            "attributes": {
              "type": "CaseHistory",
              "url": "/services/data/v68.0/sobjects/CaseHistory/017Hs00004XaBfHIAV"
            },
            "Id": "017Hs00004XaBfHIAV",
            "CaseId": "500Hs00001kTq2WIAS",
            "Field": "Owner",
            "OldValue": "00GHs000004TzRFMA0",
            "NewValue": "005Hs000009QaDEIA0",
            "CreatedById": "005Hs000009QaBCIA0",
            "CreatedDate": "2026-11-02T11:20:19.000+0000"
          },
          {
            "attributes": {
              "type": "CaseHistory",
              "url": "/services/data/v68.0/sobjects/CaseHistory/017Hs00004XaBjKIAV"
            },
            "Id": "017Hs00004XaBjKIAV",
            "CaseId": "500Hs00001kTq2WIAS",
            "Field": "Status",
            "OldValue": "Working",
            "NewValue": "Closed",
            "CreatedById": "005Hs000009QaDEIA0",
            "CreatedDate": "2026-11-04T15:40:31.000+0000"
          }
        ]
      },
      "EmailMessages": null
    },
    {
      "attributes": {
        "type": "Case",
        "url": "/services/data/v68.0/sobjects/Case/500Hs00001kTq9dIAC"
      },
      "Id": "500Hs00001kTq9dIAC",
      "CaseNumber": "00048219",
      "AccountId": null,
      "ContactId": null,
      "RecordTypeId": "012Hs000001PvKLIA0",
      "ParentId": null,
      "Subject": null,
      "Description": null,
      "Status": "New",
      "IsClosed": false,
      "IsEscalated": false,
      "Priority": "Medium",
      "Origin": "Web",
      "Reason": null,
      "Type": null,
      "OwnerId": "00GHs000004TzRFMA0",
      "SuppliedName": null,
      "SuppliedEmail": null,
      "SuppliedPhone": null,
      "SuppliedCompany": null,
      "ContactEmail": null,
      "ContactPhone": null,
      "Language": null,
      "MasterRecordId": null,
      "CreatedDate": "2026-11-04T16:01:55.000+0000",
      "ClosedDate": null,
      "LastModifiedDate": "2026-11-04T16:01:55.000+0000",
      "SystemModstamp": "2026-11-04T16:01:55.000+0000",
      "IsDeleted": false,
      "Account": null,
      "Owner": {
        "attributes": {
          "type": "Group",
          "url": "/services/data/v68.0/sobjects/Group/00GHs000004TzRFMA0"
        },
        "Name": "Tier 1 Support"
      },
      "CaseComments": null,
      "Histories": null,
      "EmailMessages": null
    }
  ]
}
```

What to copy exactly:

- Envelope: `totalSize`, `done`, `records`, and `nextRecordsUrl` only while `done` is false. The next page is a plain GET on `nextRecordsUrl` with no parameters [doc: [query](https://developer.salesforce.com/docs/platform/api-rest/guide/dome-query.md), [more results](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-query-more-results.md)].
- Every record, parent record and child record has `attributes` with `type` and `url` [doc].
- Child queries come back as a nested result with its own `totalSize`, `done` and `records` [doc: [query results](https://developer.salesforce.com/docs/platform/salesforce-soql-sosl/guide/sforce-api-calls-soql-relationships-query-results.md)]. A child list with no rows is `null`, not an empty list [seen].
- Only the fields you select are returned. A selected field with no value is `null`; a field you did not select is absent [seen].
- Ids are 18 characters: 15 case-sensitive characters plus a 3 character checksum. The samples here have valid checksums.
- A change of owner writes **two** history rows, one with names and one with ids [doc]. Count one reassignment, not two.
- `OldValue` and `NewValue` hold at most 255 characters and cannot be filtered on [doc].
- `Description` (32 KB) and `TextBody` cannot be used in a `WHERE` clause [doc].

### Response: EmailMessage

```json
{
  "totalSize": 1,
  "done": true,
  "records": [
    {
      "attributes": {
        "type": "EmailMessage",
        "url": "/services/data/v68.0/sobjects/EmailMessage/02sHs00001ZyXwVIAV"
      },
      "Id": "02sHs00001ZyXwVIAV",
      "ParentId": "500Hs00001kTq2WIAS",
      "RelatedToId": "500Hs00001kTq2WIAS",
      "Incoming": true,
      "Status": "2",
      "Subject": "Kettle K-200 trips the breaker after descaling",
      "FromName": "Odalys Brenquist",
      "FromAddress": "odalys.brenquist@example.com",
      "ToAddress": "support@larkfield-kettles.example",
      "CcAddress": null,
      "BccAddress": null,
      "TextBody": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil.\r\nMy number is +1 202 555 0142.\r\n\r\nOdalys",
      "HtmlBody": null,
      "MessageDate": "2026-11-02T08:13:52.000+0000",
      "MessageIdentifier": "<b7f1c2e0-4a@mail.example.com>",
      "ThreadIdentifier": null,
      "ReplyToEmailMessageId": null,
      "HasAttachment": false,
      "IsBounced": false,
      "AutomationType": null,
      "CreatedDate": "2026-11-02T08:14:07.000+0000",
      "SystemModstamp": "2026-11-02T08:14:09.000+0000",
      "IsDeleted": false
    }
  ]
}
```

`Status` is a picklist stored as a digit in a string. The object reference lists only `0` to `5` and explains `3` (Sent) [doc]; we read the others as 0 New, 1 Read, 2 Replied, 4 Forwarded, 5 Draft [seen]. `AutomationType` says whether an outgoing email was written by a person or generated by AI [doc]. Leave out AI-written replies, otherwise the new model learns from an old model.

### Response: approval

```json
{
  "totalSize": 1,
  "done": true,
  "records": [
    {
      "attributes": {
        "type": "ProcessInstance",
        "url": "/services/data/v68.0/sobjects/ProcessInstance/04gHs000005GhJkIAK"
      },
      "Id": "04gHs000005GhJkIAK",
      "TargetObjectId": "006Hs00001UvWxYIAV",
      "Status": "Rejected",
      "SubmittedById": "005Hs000009QaBCIA0",
      "LastActorId": "005Hs000009QaDEIA0",
      "CreatedDate": "2026-10-12T13:05:00.000+0000",
      "CompletedDate": "2026-10-13T09:47:26.000+0000",
      "ElapsedTimeInHours": 20.71,
      "Steps": {
        "totalSize": 2,
        "done": true,
        "records": [
          {
            "attributes": {
              "type": "ProcessInstanceStep",
              "url": "/services/data/v68.0/sobjects/ProcessInstanceStep/04hHs000006MnPqIAK"
            },
            "Id": "04hHs000006MnPqIAK",
            "StepStatus": "Started",
            "Comments": "18 percent discount, two year term.",
            "ActorId": "005Hs000009QaBCIA0",
            "OriginalActorId": "005Hs000009QaBCIA0",
            "CreatedDate": "2026-10-12T13:05:00.000+0000"
          },
          {
            "attributes": {
              "type": "ProcessInstanceStep",
              "url": "/services/data/v68.0/sobjects/ProcessInstanceStep/04hHs000006MnRsIAK"
            },
            "Id": "04hHs000006MnRsIAK",
            "StepStatus": "Rejected",
            "Comments": "Above the 15 percent limit for this segment. Resubmit with a volume commitment.",
            "ActorId": "005Hs000009QaDEIA0",
            "OriginalActorId": "005Hs000009QaDEIA0",
            "CreatedDate": "2026-10-13T09:47:26.000+0000"
          }
        ]
      }
    }
  ]
}
```

`StepStatus` is one of Approved, Fault, Held, NoResponse, Pending, Reassigned, Rejected, Removed, Started [doc]. When one approver decides for all, the others become `NoResponse`: that is not a vote [doc].

### Incremental sync

- Query by `SystemModstamp`, ordered by `SystemModstamp, Id`, and start the next run a few minutes before the last value seen. `SystemModstamp` also moves on automated changes, `LastModifiedDate` does not.
- A new comment or email does not reliably move the parent case. Sync CaseComment, CaseHistory and EmailMessage on their own dates as well.
- A query cursor lives for 2 days [doc: [cursor limits](https://developer.salesforce.com/docs/platform/salesforce-app-limits-cheatsheet/guide/salesforce-app-limits-platform-apicursors.md)].
- Above roughly 50,000 rows use Bulk API 2.0 [seen]. It returns CSV and does not support nested child queries, so the shape is different.

### Rate limits

Counted per org over 24 hours, not per app: each Salesforce licence adds 1,000 calls (Enterprise) or 5,000 (Unlimited, Performance) [doc]. The formula for Enterprise is 100,000 + (licences x calls per licence type) + purchased add-ons, so an org with 15 licences has 115,000 [doc: [limits](https://developer.salesforce.com/docs/platform/salesforce-app-limits-cheatsheet/guide/salesforce-app-limits-platform-api.md)]. At most 25 requests longer than 20 seconds at once in production, 5 in developer orgs [doc]. The response header `Sforce-Limit-Info` shows use, for example `api-usage=18/15000`. When exceeded the API returns `REQUEST_LIMIT_EXCEEDED`.
Source: <https://developer.salesforce.com/docs/platform/salesforce-app-limits-cheatsheet/guide/salesforce-app-limits-platform-api.md>

Errors are a JSON **array**, not an object [doc: [errors](https://developer.salesforce.com/docs/platform/api-rest/guide/errorcodes.md)]:

```json
[
  {
    "message": "Session expired or invalid",
    "errorCode": "INVALID_SESSION_ID"
  }
]
```

### Deletions and permissions

- `/query` silently leaves out deleted rows. `/queryAll` includes rows in the recycle bin with `IsDeleted: true` [doc: [queryAll](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-queryall.md)].
- `GET /services/data/v68.0/sobjects/Case/deleted/?start=...&end=...` lists deletions, at most 15 days back and at most 600,000 ids [doc: [get deleted](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-getdeleted.md)]. The property is `id` in lower case here, unlike everywhere else:

```json
{
  "deletedRecords": [
    {
      "id": "500Hs00001kTr7BIAS",
      "deletedDate": "2026-11-05T10:12:44.000+0000"
    }
  ],
  "earliestDateAvailable": "2026-10-21T04:00:00.000+0000",
  "latestDateCovered": "2026-11-06T00:00:00.000+0000"
}
```

- A merged case is deleted and its `MasterRecordId` names the surviving case [doc].
- The API returns what the connected user may see. Hidden records are missing with no message, and a hidden field makes the whole query fail with `INVALID_FIELD` [seen]. The interface must therefore say "we can see 1,284 cases with this login", not "you have 1,284 cases".

### Personal data

`SuppliedName`, `SuppliedEmail`, `SuppliedPhone`, `SuppliedCompany`, `ContactEmail`, `ContactPhone`, `ContactMobile`, `ContactFax`, `Contact.*`, `Account.Name` (person accounts and small firms), `Subject`, `Description`, `CommentBody`, all of `EmailMessage` including `Headers`, and `OldValue` / `NewValue` for owner names.

### Usable labels

| Field | Meaning | Caution |
| --- | --- | --- |
| `Status`, `IsClosed`, `ClosedDate` | resolved or not | picklists are customised in nearly every org, read them with `describe` |
| `Reason`, `Type` | category for routing or triage | often defaulted, check how many are the first value in the list |
| `IsEscalated`, `CaseHistory.Field = 'Owner'` | first handling was not enough | remove shift handovers |
| `ProcessInstanceStep.StepStatus` and `Comments` | expert decision with a reason | the best label in Salesforce |
| `StageName`, `IsWon` on Opportunity | won or lost | many causes besides the text |

Salesforce has **no standard CSAT field on Case**. Do not mock one as standard. It is a custom field (name ends in `__c`) or a survey object.

## 4. Zendesk Support

Machine-readable description: <https://developer.zendesk.com/zendesk/oas.yaml> (OpenAPI, "Support API" 2.0.0, read 2026-12-23).

### Authentication

`Authorization: Bearer <OAuth access token>`. **API tokens (basic auth with `email/token:key`) are now marked deprecated** and existing users are told to move to OAuth [doc]. An app used by several customers must use a **global OAuth client**, because the developer terms forbid customers to share API credentials with a vendor [doc].
Source: <https://developer.zendesk.com/api-reference/introduction/security-and-auth/>

The incremental exports and the satisfaction ratings list need an **admin** user [doc].

### Objects worth collecting

Tickets, comments, audits, satisfaction (two different systems, see below), ticket metrics.

### Response: tickets (incremental export, cursor based)

`GET /api/v2/incremental/tickets/cursor.json?start_time=1793577600`

```json
{
  "tickets": [
    {
      "url": "https://larkfieldkettles.zendesk.com/api/v2/tickets/48213.json",
      "id": 48213,
      "external_id": null,
      "via": {
        "channel": "email",
        "source": {
          "from": {
            "address": "odalys.brenquist@example.com",
            "name": "Odalys Brenquist"
          },
          "to": {
            "name": "Larkfield Support",
            "address": "support@larkfieldkettles.zendesk.com"
          },
          "rel": null
        }
      },
      "created_at": "2026-11-02T08:14:07Z",
      "updated_at": "2026-11-05T09:00:12Z",
      "generated_timestamp": 1793869212,
      "type": "incident",
      "subject": "Kettle K-200 trips the breaker after descaling",
      "raw_subject": "Kettle K-200 trips the breaker after descaling",
      "description": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142.",
      "priority": "high",
      "status": "solved",
      "recipient": "support@larkfieldkettles.zendesk.com",
      "requester_id": 21978392001,
      "submitter_id": 21978392001,
      "assignee_id": 21900235323,
      "organization_id": null,
      "group_id": 21900098738,
      "collaborator_ids": [],
      "follower_ids": [],
      "email_cc_ids": [],
      "forum_topic_id": null,
      "problem_id": null,
      "has_incidents": false,
      "is_public": true,
      "due_at": null,
      "tags": [
        "electrical",
        "k-200",
        "warranty"
      ],
      "custom_fields": [
        {
          "id": 21900027642,
          "value": "K-200"
        },
        {
          "id": 21900027648,
          "value": null
        }
      ],
      "satisfaction_rating": {
        "score": "offered"
      },
      "sharing_agreement_ids": [],
      "custom_status_id": 21900000005,
      "encoded_id": "Q4ZK2P-81VR",
      "fields": [
        {
          "id": 21900027642,
          "value": "K-200"
        },
        {
          "id": 21900027648,
          "value": null
        }
      ],
      "followup_ids": [],
      "ticket_form_id": 21900004411,
      "brand_id": 21900001234,
      "allow_channelback": false,
      "allow_attachments": true,
      "from_messaging_channel": false
    }
  ],
  "after_url": "https://larkfieldkettles.zendesk.com/api/v2/incremental/tickets/cursor.json?cursor=MTc5Mzg2OTIxMi4wfHw0ODIxMw%3D%3D",
  "after_cursor": "MTc5Mzg2OTIxMi4wfHw0ODIxMw==",
  "before_url": null,
  "before_cursor": null,
  "end_of_stream": true
}
```

- Save `after_cursor` when `end_of_stream` is true and start the next sync from it [doc: [incremental exports](https://developer.zendesk.com/documentation/ticketing/managing-tickets/using-the-incremental-export-api/)].
- This envelope (`after_cursor`, `end_of_stream` at the top level) is **not** the same as normal cursor pagination (`meta.has_more`, `links.next`), and both differ from the old offset style (`count`, `next_page`, `previous_page`). A mock needs all three [doc: [pagination](https://developer.zendesk.com/api-reference/introduction/pagination/)].
- Status is `new`, `open`, `pending`, `hold`, `solved` or `closed`; accounts with custom statuses also have `custom_status_id`. Exports add a seventh value, `deleted` [doc].
- `priority` and `type` are often `null` [doc]. `support_type` (`agent` or `ai_agent`) shows tickets handled by a bot [doc]. Leave those out of the "expert answer" set.
- `satisfaction_rating` is `null` on plans without CSAT, otherwise an object with at least `score` [doc].
- `description` is the first comment. Do not count it twice.
- `updated_at` moves only when there is a ticket event; `generated_timestamp` moves on every change, including Zendesk's own [doc].

### Response: comments

`GET /api/v2/tickets/48213/comments.json?page[size]=100`

```json
{
  "comments": [
    {
      "id": 21900127401,
      "type": "Comment",
      "author_id": 21978392001,
      "body": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142.",
      "html_body": "<div class=\"zd-comment\" dir=\"auto\"><p dir=\"auto\">Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142.</p></div>",
      "plain_body": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142.",
      "public": true,
      "attachments": [],
      "audit_id": 21900432567,
      "via": {
        "channel": "email",
        "source": {
          "from": {
            "address": "odalys.brenquist@example.com",
            "name": "Odalys Brenquist"
          },
          "to": {
            "name": "Larkfield Support",
            "address": "support@larkfieldkettles.zendesk.com"
          },
          "rel": null
        }
      },
      "created_at": "2026-11-02T08:14:07Z",
      "metadata": {
        "system": {
          "message_id": "<b7f1c2e0-4a@mail.example.com>",
          "ip_address": "203.0.113.24"
        },
        "custom": {}
      }
    },
    {
      "id": 21900127466,
      "type": "Comment",
      "author_id": 21900235323,
      "body": "Limescale solution may have reached the contacts. Checking warranty.",
      "html_body": "<div class=\"zd-comment\" dir=\"auto\"><p dir=\"auto\">Limescale solution may have reached the contacts. Checking warranty.</p></div>",
      "plain_body": "Limescale solution may have reached the contacts. Checking warranty.",
      "public": false,
      "attachments": [],
      "audit_id": 21900432601,
      "via": {
        "channel": "web",
        "source": {
          "from": {},
          "to": {},
          "rel": null
        }
      },
      "created_at": "2026-11-02T11:20:19Z",
      "metadata": {
        "system": {
          "client": "Mozilla/5.0",
          "ip_address": "203.0.113.80",
          "location": "Leiden, Netherlands"
        },
        "custom": {}
      }
    }
  ],
  "meta": {
    "has_more": false,
    "after_cursor": "eyJvIjoiY3JlYXRlZF9hdCJ9",
    "before_cursor": "eyJvIjoiY3JlYXRlZF9hdCIsInYiOjF9"
  },
  "links": {
    "prev": "https://larkfieldkettles.zendesk.com/api/v2/tickets/48213/comments.json?page%5Bbefore%5D=eyJvIjoiY3JlYXRlZF9hdCIsInYiOjF9&page%5Bsize%5D=100",
    "next": "https://larkfieldkettles.zendesk.com/api/v2/tickets/48213/comments.json?page%5Bafter%5D=eyJvIjoiY3JlYXRlZF9hdCJ9&page%5Bsize%5D=100"
  }
}
```

`public: false` is an internal note. This is often the most valuable text (the expert's reasoning) and the least shareable. `metadata.system` can hold the customer's IP address and location [doc]: drop it at intake.

### Response: audits

`GET /api/v2/tickets/48213/audits.json`

```json
{
  "audits": [
    {
      "id": 21900432601,
      "ticket_id": 48213,
      "created_at": "2026-11-02T11:20:19Z",
      "author_id": 21900235323,
      "metadata": {
        "system": {
          "client": "Mozilla/5.0",
          "ip_address": "203.0.113.80",
          "location": "Leiden, Netherlands"
        },
        "custom": {}
      },
      "events": [
        {
          "id": 21900432602,
          "type": "Comment",
          "public": false,
          "body": "Limescale solution may have reached the contacts. Checking warranty.",
          "html_body": "<div class=\"zd-comment\" dir=\"auto\"><p dir=\"auto\">Limescale solution may have reached the contacts. Checking warranty.</p></div>",
          "attachments": []
        },
        {
          "id": 21900432603,
          "type": "Change",
          "field_name": "assignee_id",
          "value": "21900235323",
          "previous_value": null
        },
        {
          "id": 21900432604,
          "type": "Change",
          "field_name": "group_id",
          "value": "21900098738",
          "previous_value": "21900098701"
        },
        {
          "id": 21900432605,
          "type": "Change",
          "field_name": "status",
          "value": "open",
          "previous_value": "new",
          "via": {
            "channel": "rule",
            "source": {
              "from": {
                "id": 21935079792,
                "title": "Assign to first responder"
              },
              "rel": "trigger",
              "to": {}
            }
          }
        }
      ],
      "via": {
        "channel": "web",
        "source": {
          "from": {},
          "to": {},
          "rel": null
        }
      }
    }
  ],
  "count": 1,
  "next_page": null,
  "previous_page": null
}
```

An audit is one save, and `events` is everything that save changed. `Change` events carry `field_name`, `previous_value` and `value`; ids come as strings here although they are numbers on the ticket [seen]. An event with `via.channel: "rule"` was made by a trigger or automation, not by a person [doc]: exclude those when counting reassignments.

### Response: satisfaction

Zendesk has two CSAT systems and an account uses only one of them at a time [doc].

**Legacy ratings**, `GET /api/v2/satisfaction_ratings.json` [doc: [satisfaction ratings](https://developer.zendesk.com/api-reference/ticketing/ticket-management/satisfaction_ratings/)]:

```json
{
  "satisfaction_ratings": [
    {
      "url": "https://larkfieldkettles.zendesk.com/api/v2/satisfaction_ratings/21900035436.json",
      "id": 21900035436,
      "assignee_id": 21900235323,
      "group_id": 21900098738,
      "requester_id": 21978392001,
      "ticket_id": 48213,
      "score": "bad",
      "comment": "It worked in the end but I had to explain the problem three times.",
      "reason": "The issue took too long to resolve",
      "reason_id": 21900000101,
      "created_at": "2026-11-05T09:02:51Z",
      "updated_at": "2026-11-05T09:02:51Z"
    }
  ],
  "count": 1,
  "next_page": null,
  "previous_page": null
}
```

The list returns every state over time (`offered`, then `bad`, then `good`) as separate rows [doc]. Take the latest per ticket.

**Survey responses, the current system**, `GET /api/v2/guide/survey_responses` [doc: [survey responses](https://developer.zendesk.com/api-reference/ticketing/ticket-management/csat_survey_responses/)]:

```json
{
  "survey_responses": [
    {
      "id": "01KC3V7Q5ZB8N2M4X6T9R0WYPD",
      "responder_id": 21978392001,
      "subject_zrns": [
        "zen:ticket:48213"
      ],
      "subjects": [
        {
          "id": "48213",
          "type": "ticket",
          "zrn": "zen:ticket:48213"
        }
      ],
      "survey": {
        "id": "01KA58KJ9RAE0D2EK7HRVM7Z8F",
        "version": 3,
        "state": "enabled"
      },
      "expires_at": "2026-12-05T09:00:12.000Z",
      "answers": [
        {
          "type": "rating_scale",
          "rating": 2,
          "rating_category": "bad",
          "question": {
            "type": "rating_scale_emoji",
            "id": "01KA58M2T3H7Q9V1C5E8G0J4NB",
            "alias": "customer satisfaction",
            "sub_type": "customer_satisfaction"
          },
          "created_at": "2026-11-05T09:02:51.000Z",
          "updated_at": "2026-11-05T09:02:51.000Z"
        },
        {
          "type": "open_ended",
          "value": "It worked in the end but I had to explain the problem three times.",
          "question": {
            "type": "open_ended",
            "id": "01KA58M9XK4R6W2D8F0P3S5YTZ",
            "alias": "comment",
            "headline": {
              "type": "static",
              "value": "Anything else you would like to share about your experience?"
            }
          },
          "created_at": "2026-11-05T09:02:51.000Z",
          "updated_at": "2026-11-05T09:02:51.000Z"
        }
      ]
    }
  ],
  "meta": {
    "has_more": false,
    "after_cursor": "MDFLQzNW",
    "before_cursor": "MDFLQzNW"
  },
  "links": {
    "next": null,
    "prev": null
  }
}
```

Ids are strings, the ticket link is a resource name (`zen:ticket:48213`), an answer can be `skipped`, and `rating_category` is `good`, `neutral` or `bad` [doc]. 

### Other incremental streams

- `GET /api/v2/incremental/ticket_events.json?start_time=...&include=comment_events` gives changes and comments for many tickets in one call, time based only [doc]. For a first load this is far cheaper than calling comments and audits for each ticket.
- Time based exports repeat records at page edges. Remove duplicates on `id` plus `updated_at` (tickets) or `id` plus `created_at` (events). Stop on `end_of_stream`, not on `count` [doc].

### Rate limits

Per account and minute: Team 200, Growth and Professional 400, Enterprise 700, Enterprise Plus or the High Volume add-on 2,500. **Incremental exports: 10 per minute** (30 with the add-on). Offset pagination stops at 10,000 records with HTTP 400. Over the limit: HTTP 429 with `Retry-After` in seconds. Headers: `X-Rate-Limit`, `X-Rate-Limit-Remaining`, `ratelimit-reset` [doc: [rate limits](https://developer.zendesk.com/api-reference/introduction/rate-limits/)].

### Deletions and permissions

- A deleted ticket stays in the export with `status: "deleted"`. After 30 days its text is overwritten: subject and description become `SCRUBBED`, text fields `X`, numbers `0`. About 90 days later it disappears from the export [doc]. A connector that does not filter this will train a model on the word SCRUBBED.
- An agent may be limited to their own groups. Exports need an admin and return everything, so check that the person who connects may also decide about all of it.

### Personal data

`requester_id`, `submitter_id` (link to a user with name, email, phone), `via.source.from`, `recipient`, `subject`, `description`, comment `body` / `html_body` / `plain_body`, attachments, `metadata.system.ip_address`, `location`, `latitude`, `longitude`, custom fields, rating `comment`.

### Usable labels

| Field | Meaning | Caution |
| --- | --- | --- |
| rating `score` or survey `rating_category` | customer opinion | few customers answer, and unhappy ones more often |
| rating `reason` | why it was bad | only on `bad` |
| ticket metrics `reopens` | the answer did not solve it | strong and objective |
| ticket metrics `assignee_stations`, `group_stations` | number of agents and teams the ticket passed through | good routing label |
| audit `Change` on `group_id`, `assignee_id` | the correct team is the last one | exclude rule events |
| `reply_time_in_minutes`, `full_resolution_time_in_minutes` | speed, in calendar and business minutes | not quality |

## 5. Slack

### Authentication

OAuth v2. A bot token starts with `xoxb-`, a user token with `xoxp-`; with token rotation the access token lasts 43,200 seconds and comes with a refresh token [doc: [oauth.v2.access](https://docs.slack.dev/reference/methods/oauth.v2.access)]. Scopes to read history: `channels:history`, `groups:history` (private), `im:history`, `mpim:history`. Email addresses need `users:read.email` as well as `users:read` [doc]. A bot sees only channels it was added to [doc].

### Objects worth collecting

Channel messages, thread replies, reactions (inside the message), users, channels.

### Response: channel history

`GET https://slack.com/api/conversations.history?channel=C07SUPPORT&limit=200` [doc: [conversations.history](https://docs.slack.dev/reference/methods/conversations.history)]

```json
{
  "ok": true,
  "messages": [
    {
      "user": "U07IVOHALD",
      "type": "message",
      "ts": "1793611267.204519",
      "client_msg_id": "6d0c4c5e-1f0e-4a2b-9a55-0c2f7d1b8e10",
      "text": "Second K-200 this week tripping the breaker after descaling. Is <#C07HWTEAM1|hardware> aware? <@U07PRIYASO>",
      "team": "T07LARKFLD",
      "blocks": [
        {
          "type": "rich_text",
          "block_id": "b9Kx",
          "elements": [
            {
              "type": "rich_text_section",
              "elements": [
                {
                  "type": "text",
                  "text": "Second K-200 this week tripping the breaker after descaling."
                }
              ]
            }
          ]
        }
      ],
      "thread_ts": "1793611267.204519",
      "reply_count": 2,
      "reply_users_count": 2,
      "latest_reply": "1793612950.118329",
      "reply_users": [
        "U07PRIYASO",
        "U07IVOHALD"
      ],
      "is_locked": false,
      "subscribed": false,
      "reactions": [
        {
          "name": "eyes",
          "users": [
            "U07PRIYASO"
          ],
          "count": 1
        },
        {
          "name": "white_check_mark",
          "users": [
            "U07IVOHALD",
            "U07PRIYASO"
          ],
          "count": 2
        }
      ]
    },
    {
      "subtype": "channel_join",
      "user": "U07PRIYASO",
      "text": "<@U07PRIYASO> has joined the channel",
      "type": "message",
      "ts": "1793610002.000300"
    }
  ],
  "has_more": true,
  "pin_count": 0,
  "response_metadata": {
    "next_cursor": "bmV4dF90czoxNzkzNjEwMDAyMDAwMzAw"
  }
}
```

- **Thread replies are not in this response.** For every message with `reply_count` call `conversations.replies`. Mocks that put replies in line hide the most expensive part of the sync.
- Newest first here, oldest first in `conversations.replies` [doc].
- `ts` is a string and the id of the message within its channel [doc]. Reading it as a number loses digits. The unique key is team, channel, `ts`.
- The message does not contain the channel id. Store it from the request.
- Errors come back as **HTTP 200 with `ok: false`** and an `error` string, for example `{"ok": false, "error": "channel_not_found"}` [doc]. Exception: rate limiting is HTTP 429 with `Retry-After`.
- `text` contains markup: `<@U07PRIYASO>`, `<#C07HWTEAM1|hardware>`, `<https://...|label>`, and `&amp;`, `&lt;`, `&gt;`. Replace user ids with pseudonyms, and decode the rest.
- Skip messages with a `subtype` such as `channel_join` or `bot_message` [doc].

### Response: thread

`GET https://slack.com/api/conversations.replies?channel=C07SUPPORT&ts=1793611267.204519` [doc: [conversations.replies](https://docs.slack.dev/reference/methods/conversations.replies)]. The first message is the parent itself.

```json
{
  "ok": true,
  "messages": [
    {
      "user": "U07IVOHALD",
      "type": "message",
      "ts": "1793611267.204519",
      "text": "Second K-200 this week tripping the breaker after descaling. Is <#C07HWTEAM1|hardware> aware? <@U07PRIYASO>",
      "team": "T07LARKFLD",
      "thread_ts": "1793611267.204519",
      "reply_count": 2,
      "reply_users_count": 2,
      "latest_reply": "1793612950.118329",
      "reply_users": [
        "U07PRIYASO",
        "U07IVOHALD"
      ],
      "is_locked": false,
      "subscribed": false
    },
    {
      "user": "U07PRIYASO",
      "type": "message",
      "ts": "1793611830.882049",
      "text": "Yes. The base seal is the cause. Ship RB-210 and do not ask for the kettle back.",
      "team": "T07LARKFLD",
      "thread_ts": "1793611267.204519",
      "parent_user_id": "U07IVOHALD",
      "edited": {
        "user": "U07PRIYASO",
        "ts": "1793611854.000000"
      }
    },
    {
      "user": "U07IVOHALD",
      "type": "message",
      "ts": "1793612950.118329",
      "text": "That fixed it, thanks.",
      "team": "T07LARKFLD",
      "thread_ts": "1793611267.204519",
      "parent_user_id": "U07IVOHALD"
    }
  ],
  "has_more": false
}
```

### Response: user

`GET https://slack.com/api/users.info?user=U07PRIYASO` [doc: [users.info](https://docs.slack.dev/reference/methods/users.info)]

```json
{
  "ok": true,
  "user": {
    "id": "U07PRIYASO",
    "team_id": "T07LARKFLD",
    "name": "priya.solvang",
    "deleted": false,
    "color": "9f69e7",
    "real_name": "Priya Solvang",
    "tz": "Europe/Amsterdam",
    "tz_label": "Central European Time",
    "tz_offset": 3600,
    "profile": {
      "title": "Hardware support lead",
      "phone": "",
      "real_name": "Priya Solvang",
      "real_name_normalized": "Priya Solvang",
      "display_name": "priya",
      "display_name_normalized": "priya",
      "status_text": "",
      "status_emoji": "",
      "avatar_hash": "ge3b51ca72de",
      "email": "priya.solvang@larkfield-kettles.example",
      "image_24": "https://avatars.example/24.png",
      "image_512": "https://avatars.example/512.png",
      "team": "T07LARKFLD"
    },
    "is_admin": false,
    "is_owner": false,
    "is_primary_owner": false,
    "is_restricted": false,
    "is_ultra_restricted": false,
    "is_bot": false,
    "is_app_user": false,
    "updated": 1793600000
  }
}
```

### Incremental sync

There is no change feed for polling. Use `oldest=<last ts>` for new messages. That misses new replies to old threads, edits and deletions, so read the last 30 days again on each run, or subscribe to the Events API, which sends `message_changed` and `message_deleted` [doc].

### Rate limits

| App type | `conversations.history` and `conversations.replies` |
| --- | --- |
| internal app built by the customer for itself, or approved in the Slack Marketplace | Tier 3: 50 or more calls per minute, up to 999 messages per call |
| app sold to customers but not in the Marketplace, created or installed after 2025-05-29 | **1 call per minute, at most 15 messages** |

[doc: [rate limits](https://docs.slack.dev/apis/web-api/rate-limits), [change notice of 2025-05-29](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps)]. At the lower limit 10,000 messages take more than 11 hours, without the threads. The connector must know which kind of app it is.

### Deletions and permissions

- A deleted message is simply absent from later history calls [doc]. Only the event tells you:

```json
{
  "token": "example-verification-token",
  "team_id": "T07LARKFLD",
  "api_app_id": "A07ENABLE1",
  "event": {
    "type": "message",
    "subtype": "message_deleted",
    "hidden": true,
    "channel": "C07SUPPORT",
    "ts": "1793620011.000100",
    "deleted_ts": "1793611830.882049"
  },
  "type": "event_callback",
  "authorizations": [
    {
      "team_id": "T07LARKFLD",
      "user_id": "U07BOTUSER",
      "is_bot": true,
      "is_enterprise_install": false
    }
  ],
  "event_id": "Ev07DEL0001",
  "event_time": 1793620011
}
```

- `edited` shows that a message changed, but the old text is not available [doc].
- Channel object: `is_private`, `is_im`, `is_mpim`, `is_ext_shared` (shared with another company, so part of the text belongs to someone else) [doc: [conversations.info](https://docs.slack.dev/reference/methods/conversations.info)]. Suggested default: public channels only, never direct messages, and never externally shared channels without a separate decision.

### Personal data

`user` ids, `profile.*` (real name, email, phone, title, photos), names in `text`, `status_text`, file names and links.

### Usable labels

Slack has no outcome field. Usable weak signals: a tick reaction by the person who asked, "that fixed it" as the last message by the asker, and the reply just before it as the accepted answer. These are guesses. Mark them as weak labels and have a person review a sample.

## 6. Email: Gmail API

Machine-readable description: <https://gmail.googleapis.com/$discovery/rest?version=v1> (revision 20261214).

### Authentication

OAuth 2.0. `gmail.readonly` and `gmail.metadata` are **restricted** scopes: a public app must pass Google's verification, and a security assessment if it stores the data on servers [doc: [scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)]. The discovery document also lists `gmail.messages.readonly`, which the scopes page does not describe yet [open]. For a whole company the usual way is a service account with domain-wide delegation.

### Objects worth collecting

Threads, messages, labels, attachments (metadata first), history.

### Response: list, then get

`GET /gmail/v1/users/me/messages?q=to:support after:2026/11/01&maxResults=100` returns **only ids** [doc]:

```json
{
  "messages": [
    {
      "id": "19a43f0c7be21d58",
      "threadId": "19a43f0c7be21d58"
    },
    {
      "id": "19a4498ed0316fa2",
      "threadId": "19a43f0c7be21d58"
    }
  ],
  "nextPageToken": "09876543210987654321",
  "resultSizeEstimate": 2
}
```

`GET /gmail/v1/users/me/messages/19a43f0c7be21d58?format=full`

```json
{
  "id": "19a43f0c7be21d58",
  "threadId": "19a43f0c7be21d58",
  "labelIds": [
    "UNREAD",
    "IMPORTANT",
    "CATEGORY_PERSONAL",
    "INBOX"
  ],
  "snippet": "Hello, I descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil. My number is +1 202 555 0142. Odalys",
  "payload": {
    "partId": "",
    "mimeType": "multipart/alternative",
    "filename": "",
    "headers": [
      {
        "name": "Delivered-To",
        "value": "support@larkfield-kettles.example"
      },
      {
        "name": "MIME-Version",
        "value": "1.0"
      },
      {
        "name": "From",
        "value": "Odalys Brenquist <odalys.brenquist@example.com>"
      },
      {
        "name": "Date",
        "value": "Mon, 2 Nov 2026 09:13:52 +0100"
      },
      {
        "name": "Message-ID",
        "value": "<b7f1c2e0-4a@mail.example.com>"
      },
      {
        "name": "Subject",
        "value": "Kettle K-200 trips the breaker after descaling"
      },
      {
        "name": "To",
        "value": "support@larkfield-kettles.example"
      },
      {
        "name": "Content-Type",
        "value": "multipart/alternative; boundary=\"000000000000a1b2c3\""
      }
    ],
    "body": {
      "size": 0
    },
    "parts": [
      {
        "partId": "0",
        "mimeType": "text/plain",
        "filename": "",
        "headers": [
          {
            "name": "Content-Type",
            "value": "text/plain; charset=\"UTF-8\""
          }
        ],
        "body": {
          "size": 144,
          "data": "SGVsbG8sDQoNCkkgZGVzY2FsZWQgdGhlIGtldHRsZSBvbiBTdW5kYXkgYW5kIHNpbmNlIHRoZW4gaXQgdHJpcHMgdGhlIGJyZWFrZXIgd2hlbiBpdCByZWFjaGVzIGEgYm9pbC4NCk15IG51bWJlciBpcyArMSAyMDIgNTU1IDAxNDIuDQoNCk9kYWx5cw0K"
        }
      },
      {
        "partId": "1",
        "mimeType": "text/html",
        "filename": "",
        "headers": [
          {
            "name": "Content-Type",
            "value": "text/html; charset=\"UTF-8\""
          }
        ],
        "body": {
          "size": 175,
          "data": "PGRpdiBkaXI9Imx0ciI-SGVsbG8sPGJyPjxicj5JIGRlc2NhbGVkIHRoZSBrZXR0bGUgb24gU3VuZGF5IGFuZCBzaW5jZSB0aGVuIGl0IHRyaXBzIHRoZSBicmVha2VyIHdoZW4gaXQgcmVhY2hlcyBhIGJvaWwuPGJyPk15IG51bWJlciBpcyArMSAyMDIgNTU1IDAxNDIuPGJyPjxicj5PZGFseXM8L2Rpdj4NCg=="
        }
      }
    ]
  },
  "sizeEstimate": 4127,
  "historyId": "8421907",
  "internalDate": "1793607232000"
}
```

- Bodies are **base64url** (`-` and `_`), not plain base64 [doc]. `size` is the number of bytes before encoding.
- The MIME tree is recursive. With an attachment the root is `multipart/mixed` and the text sits two levels down. Look for `text/plain` at any depth.
- `internalDate` and `historyId` are strings holding 64-bit integers [doc].
- `internalDate` is when Google accepted the message, more reliable than the `Date` header [doc].
- Header names keep the sender's spelling (`Message-ID`, `Message-Id`). Compare without case.
- Large parts have `body.attachmentId` instead of `body.data` [doc].

### Incremental sync

`GET /gmail/v1/users/me/history?startHistoryId=8421907`

```json
{
  "history": [
    {
      "id": "8421950",
      "messages": [
        {
          "id": "19a4498ed0316fa2",
          "threadId": "19a43f0c7be21d58"
        }
      ],
      "messagesAdded": [
        {
          "message": {
            "id": "19a4498ed0316fa2",
            "threadId": "19a43f0c7be21d58",
            "labelIds": [
              "SENT"
            ]
          }
        }
      ]
    },
    {
      "id": "8421977",
      "messages": [
        {
          "id": "19a43f0c7be21d58",
          "threadId": "19a43f0c7be21d58"
        }
      ],
      "labelsRemoved": [
        {
          "message": {
            "id": "19a43f0c7be21d58",
            "threadId": "19a43f0c7be21d58",
            "labelIds": [
              "IMPORTANT",
              "CATEGORY_PERSONAL",
              "INBOX"
            ]
          },
          "labelIds": [
            "UNREAD"
          ]
        }
      ]
    },
    {
      "id": "8422003",
      "messages": [
        {
          "id": "19a3f0be1175c0de",
          "threadId": "19a3f0be1175c0de"
        }
      ],
      "messagesDeleted": [
        {
          "message": {
            "id": "19a3f0be1175c0de",
            "threadId": "19a3f0be1175c0de"
          }
        }
      ]
    }
  ],
  "historyId": "8422010"
}
```

When nothing changed, `history` is **absent** and only `historyId` is returned [seen]. History is usually kept for at least a week; an id that is too old gives **HTTP 404**, and then a full sync is required [doc: [sync guide](https://developers.google.com/workspace/gmail/api/guides/sync), updated 2026-09-15].

### Rate limits

New since 2026-05-01: 1,200,000 units per minute and project, **6,000 units per minute, user and project**. `messages.get` costs 20 units, or **60 when `format` is full or raw** [doc]. `messages.list` costs 5, `history.list` 2, `threads.get` 40 or 120 when full [doc]. That is about 100 full messages per minute per mailbox. Over the limit: HTTP 403 "User rate limit exceeded" [doc: [quotas](https://developers.google.com/workspace/gmail/api/reference/quota)].

From **2027-02-01 external AI agents that call Google Workspace data must go through Google's MCP servers or its command-line tool**, and paid tiers start on 2027-04-01 [doc]. Our agent is one, unless the customer's administrator certifies the project as internal. **For live reading use the MCP server (12.4)**; this section stays useful for the mailbox export and for understanding ids.

### Deletions and permissions

`messagesDeleted` means permanent deletion. Moving to the bin shows up as a label change (`TRASH`) [doc]. Messages in `SPAM` and `TRASH` are left out unless `includeSpamTrash=true` [doc].

## 7. Email: Microsoft Graph

### Authentication

OAuth 2.0 through Microsoft Entra ID. Delegated `Mail.ReadBasic` (no body) or `Mail.Read`; application permission `Mail.ReadBasic.All` or `Mail.Read` [doc]. An application permission reaches **every mailbox in the company** unless the administrator limits it with role based access control for applications in Exchange Online, which replaces the older application access policies. Careful: if `Mail.Read` is also granted in Entra ID, the wide grant wins and the limit has no effect [doc: [application RBAC](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)].

### Response: messages

`GET /v1.0/users/{id}/messages?$top=1` with the headers `Prefer: outlook.body-content-type="text"` and `Prefer: IdType="ImmutableId"`

```json
{
  "@odata.context": "https://graph.microsoft.com/v1.0/$metadata#users('5f0c2b7e-9d14-4c3a-8a61-2f7be0c4d913')/messages",
  "value": [
    {
      "@odata.etag": "W/\"CQAAABYAAAB7n3kQeLm2RrU0wq8ZPq1cAAAnjjuZ\"",
      "id": "AAMkAGI1ZTk4LWExMmQtNGM3Yi1iZmUzAAA=",
      "createdDateTime": "2026-11-02T08:13:58Z",
      "lastModifiedDateTime": "2026-11-02T11:25:40Z",
      "changeKey": "CQAAABYAAAB7n3kQeLm2RrU0wq8ZPq1cAAAnjjuZ",
      "categories": [
        "Warranty"
      ],
      "receivedDateTime": "2026-11-02T08:13:59Z",
      "sentDateTime": "2026-11-02T08:13:52Z",
      "hasAttachments": false,
      "internetMessageId": "<b7f1c2e0-4a@mail.example.com>",
      "subject": "Kettle K-200 trips the breaker after descaling",
      "bodyPreview": "Hello,\r\n\r\nI descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil.\r\nMy number is +1 202 555 0142.",
      "importance": "normal",
      "parentFolderId": "AAMkAGI1ZTk4LWExMmQtAAEMAAA=",
      "conversationId": "AAQkAGI1ZTk4LWExMmQtNGM3Yi0QAKv1=",
      "conversationIndex": "AQHcS8r1u2m0PZ0kT0eYw3r1bC5f8g==",
      "isDeliveryReceiptRequested": null,
      "isReadReceiptRequested": false,
      "isRead": true,
      "isDraft": false,
      "webLink": "https://outlook.office365.com/owa/?ItemID=AAMkAGI1ZTk4LWExMmQtNGM3Yi1iZmUzAAA%3D&exvsurl=1&viewmodel=ReadMessageItem",
      "inferenceClassification": "focused",
      "body": {
        "contentType": "text",
        "content": "Hello,\r\n\r\nI descaled the kettle on Sunday and since then it trips the breaker when it reaches a boil.\r\nMy number is +1 202 555 0142.\r\n\r\nOdalys\r\n"
      },
      "sender": {
        "emailAddress": {
          "name": "Odalys Brenquist",
          "address": "odalys.brenquist@example.com"
        }
      },
      "from": {
        "emailAddress": {
          "name": "Odalys Brenquist",
          "address": "odalys.brenquist@example.com"
        }
      },
      "toRecipients": [
        {
          "emailAddress": {
            "name": "Larkfield Support",
            "address": "support@larkfield-kettles.example"
          }
        }
      ],
      "ccRecipients": [],
      "bccRecipients": [],
      "replyTo": [],
      "flag": {
        "flagStatus": "complete",
        "completedDateTime": {
          "dateTime": "2026-11-04T00:00:00.0000000",
          "timeZone": "UTC"
        }
      }
    }
  ],
  "@odata.nextLink": "https://graph.microsoft.com/v1.0/users/5f0c2b7e-9d14-4c3a-8a61-2f7be0c4d913/messages?%24top=1&%24skip=1"
}
```

- The body is HTML unless you ask for text [doc: [list messages](https://learn.microsoft.com/en-us/graph/api/user-list-messages)].
- Page size is 10 by default [doc]. Follow `@odata.nextLink` as it is.
- **Message ids change when a message is moved to another folder**, unless every request sends `Prefer: IdType="ImmutableId"` [doc: [immutable ids](https://learn.microsoft.com/en-us/graph/outlook-immutable-id)].
- `internetMessageHeaders` and `uniqueBody` appear only when named in `$select` [doc: [message](https://learn.microsoft.com/en-us/graph/api/resources/message)]. `uniqueBody` is the reply without the quoted history, which is exactly what training data needs.

### Incremental sync

Delta query works **per folder**: `GET /me/mailFolders/{id}/messages/delta`. Follow `@odata.nextLink` until `@odata.deltaLink` appears, store that link, and call it next time [doc: [delta for messages](https://learn.microsoft.com/en-us/graph/delta-query-messages)]:

```json
{
  "@odata.context": "https://graph.microsoft.com/v1.0/$metadata#Collection(message)",
  "@odata.deltaLink": "https://graph.microsoft.com/v1.0/me/mailfolders('AAMkAGI1ZTk4LWExMmQtAAEMAAA=')/messages/delta?$deltatoken=GwcBoTmPuoGNlgXgF1nyUNMXY",
  "value": [
    {
      "@odata.type": "#microsoft.graph.message",
      "id": "AAMkAGI1ZTk4LWExMmQtNGM3Yi1iZmUyAAA=",
      "@removed": {
        "reason": "deleted"
      }
    },
    {
      "@odata.type": "#microsoft.graph.message",
      "@odata.etag": "W/\"CQAAABYAAAB7n3kQeLm2RrU0wq8ZPq1cAAASsKZz\"",
      "subject": "Kettle K-200 trips the breaker after descaling",
      "isRead": true,
      "sender": {
        "emailAddress": {
          "name": "Odalys Brenquist",
          "address": "odalys.brenquist@example.com"
        }
      },
      "id": "AAMkAGI1ZTk4LWExMmQtNGM3Yi1iZmUzAAA="
    }
  ]
}
```

- A deleted message is only an id with `@removed`. A message moved to another folder is also reported this way, so track all folders before you delete anything.
- With `$filter` a delta query returns at most 5,000 messages [doc].
- Outlook delta tokens have no fixed lifetime. An expired one gives a 40x error such as `syncStateNotFound`, or `410 Gone`: start again with a full sync [doc: [delta overview](https://learn.microsoft.com/en-us/graph/delta-query-overview)].

### Rate limits

HTTP 429 with `Retry-After` in seconds [doc: [throttling](https://learn.microsoft.com/en-us/graph/throttling)]. Outlook limits count per app and mailbox: 10,000 requests in 10 minutes and **four concurrent requests** [doc: [Outlook limits](https://learn.microsoft.com/en-us/graph/throttling-limits)].

### Both email systems: personal data and labels

Everything is personal data: addresses, names, headers (`Received` holds IP addresses), signatures with phone numbers, quoted text from third parties who never agreed to anything. Remove quoted history and signatures before anything else.

Neither system has an outcome field. Weak signals: `flag.flagStatus` = `complete` and `categories` in Outlook, user labels in Gmail, whether a reply was sent and how fast, whether the thread ended after our reply. The best "expert answer" is a sent reply (`SENT` label, or the Sent Items folder) paired with the message it answers.

## 8. Workday

Sources: OpenAPI files of 2026-12-19, linked from the public [REST directory](https://community.workday.com/sites/default/files/file-hosting/restapi/index.html), for example [helpCase v4](https://community.workday.com/sites/default/files/file-hosting/restapi/helpCase_v4_20261219_oas2.json), [businessProcess v1](https://community.workday.com/sites/default/files/file-hosting/restapi/businessProcess_v1_20261219_oas2.json), [staffing v7](https://community.workday.com/sites/default/files/file-hosting/restapi/staffing_v7_20261219_oas2.json) and [absenceManagement v5](https://community.workday.com/sites/default/files/file-hosting/restapi/absenceManagement_v5_20261219_oas2.json). The [SOAP directory](https://community.workday.com/sites/default/files/file-hosting/productionapi/index.html) is at v47.1. The date in the file name changes with each release, so read the directory page instead of hard-coding a link.

Workday holds HR data. Treat every object below as sensitive, and start with Help cases and approvals, not with worker profiles.

### Authentication

OAuth 2.0 with an API client registered inside the customer's tenant [doc: `securityDefinitions`]. Host and tenant name differ per customer: `https://{tenantHostname}/helpCase/v4/cases` in the OpenAPI file; many tenants show the longer form `https://{host}/ccx/api/helpCase/v4/{tenant}/cases` [seen]. Server to server access normally uses a refresh token of an integration system user, `POST https://{host}/ccx/oauth2/{tenant}/token` [seen, from third-party connector guides]. **Each endpoint names the security domains it needs** ("Secured By Domain"), and a missing domain gives fewer rows or fields, not always an error [seen].

### Envelope

Every collection is `{"total": 412, "data": [...]}`. `limit` defaults to 20 and has a **maximum of 100**, `offset` starts at zero [doc]. There is no next link and no cursor. A reference to another object is `{"id", "descriptor", "href"}`; `id` is 32 lowercase hexadecimal characters without dashes, or `Type=Value` when a reference id is used [doc]. Empty fields are left out of the response rather than sent as `null` [seen].

### Help case, `GET /helpCase/v4/cases`

```json
{
  "total": 412,
  "data": [
    {
      "id": "b41d7e02c9a8100123de5f6a7b8c0000",
      "caseID": "CASE-10482",
      "title": "Parental leave dates wrong on payslip",
      "detailedMessage": "My leave started on 5 October but the payslip counts from the 12th. Can you correct this before the next pay run?",
      "creationDate": "2026-10-28T07:41:09.000Z",
      "formattedCreationDate": "October 28, 2026 at 8:41 AM",
      "caseLink": "https://wd5-impl.workday.example/larkfield/d/inst/case/b41d7e02c9a8100123de5f6a7b8c0000.htmld",
      "confidential": true,
      "status": {
        "id": "9d0c1b2a3f4e10012233445566770000",
        "descriptor": "Resolved"
      },
      "type": {
        "id": "5e6f708192a310014455667788990000",
        "name": "Payroll question",
        "confidential": false,
        "inactive": false,
        "serviceCategory": {
          "id": "5e6f708192a3100144556677889a0000",
          "name": "Payroll"
        }
      },
      "serviceTeam": {
        "id": "c0ffee00112210019988776655440000",
        "descriptor": "HR Service Desk NL"
      },
      "assignee": {
        "id": "7ab2c4d6e8f0415293a4b5c6d7e8f901",
        "descriptor": "Priya Solvang",
        "person": {
          "id": "aa10bb20cc30100144dd55ee66ff0000",
          "descriptor": "Priya Solvang"
        }
      },
      "by": {
        "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
        "descriptor": "Wendel Achterberg"
      },
      "for": {
        "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
        "descriptor": "Wendel Achterberg"
      },
      "about": {
        "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
        "descriptor": "Wendel Achterberg"
      },
      "labels": [],
      "caseReopenDetails": {
        "caseReopenStatus": true,
        "caseReopenDueDate": "November 13, 2026"
      },
      "satisfactionSurvey": {
        "active": false,
        "results": {
          "id": "d1e2f3a4b5c610017788990011220000",
          "score": {
            "number": 4,
            "description": "Satisfied"
          },
          "comment": "Quick answer, but I had to explain it twice.",
          "formattedCreationDate": "November 2, 2026 at 9:05 AM"
        }
      }
    }
  ]
}
```

The conversation is at `GET /cases/{ID}/timeline`: items with `type`, `submittedBy`, `creationDate`, and `comment.content` (rich text) next to `comment.textBody` (plain) [doc]. Internal notes are at a separate path, `/cases/{ID}/internalNoteTimeline` [doc]: keep them marked as internal.

`openCases=true` returns open cases **and** those resolved or cancelled less than 7 days ago [doc].

### Business process event and its steps (approvals)

`GET /businessProcess/v1/events?worker={id}`. You must give exactly one `worker`, otherwise the response is **blank, not an error** [doc].

```json
{
  "total": 37,
  "data": [
    {
      "id": "e7c5a3918f6d100120314253647586a9",
      "descriptor": "Expense Report: Wendel Achterberg, EUR 1,284.60",
      "creationDate": "2026-11-02",
      "effectiveDate": "2026-11-02",
      "dueDate": "2026-11-06",
      "completedDate": "2026-11-04T14:22:31.000Z",
      "status": {
        "id": "a1a2a3a4a5a610018182838485868700",
        "descriptor": "Successfully Completed"
      },
      "initiator": {
        "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
        "descriptor": "Wendel Achterberg"
      },
      "for": {
        "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
        "descriptor": "Wendel Achterberg"
      },
      "overallBusinessProcess": {
        "id": "e7c5a3918f6d100120314253647586a9",
        "descriptor": "Expense Report: Wendel Achterberg, EUR 1,284.60"
      },
      "subBusinessProcesses": []
    }
  ]
}
```

`GET /businessProcess/v1/events/{ID}/completedSteps`:

```json
{
  "total": 2,
  "data": [
    {
      "id": "0b1c2d3e4f50100161728394a5b6c7d8",
      "descriptor": "Approval by Manager",
      "order": "b",
      "creationDate": "2026-11-02T09:15:00.000Z",
      "completedDate": "2026-11-03T08:02:47.000Z",
      "dueDate": "2026-11-04",
      "status": {
        "id": "a1a2a3a4a5a610018182838485868788",
        "descriptor": "Sent Back"
      },
      "completedByPerson": {
        "id": "bb20cc30dd40100155ee66ff77000000",
        "descriptor": "Ivo Haldane"
      },
      "awaitingPersons": [],
      "event": {
        "id": "e7c5a3918f6d100120314253647586a9",
        "descriptor": "Expense Report: Wendel Achterberg, EUR 1,284.60"
      },
      "comments": [
        {
          "commentDate": "2026-11-03T08:02:47.000Z",
          "person": {
            "id": "bb20cc30dd40100155ee66ff77000000",
            "descriptor": "Ivo Haldane"
          },
          "comment": "Hotel receipt is missing for the second night."
        }
      ]
    },
    {
      "id": "0b1c2d3e4f50100161728394a5b6c7d9",
      "descriptor": "Approval by Manager",
      "order": "b",
      "creationDate": "2026-11-03T11:40:12.000Z",
      "completedDate": "2026-11-04T14:22:31.000Z",
      "dueDate": "2026-11-05",
      "status": {
        "id": "a1a2a3a4a5a610018182838485868799",
        "descriptor": "Approved"
      },
      "completedByPerson": {
        "id": "bb20cc30dd40100155ee66ff77000000",
        "descriptor": "Ivo Haldane"
      },
      "awaitingPersons": [],
      "event": {
        "id": "e7c5a3918f6d100120314253647586a9",
        "descriptor": "Expense Report: Wendel Achterberg, EUR 1,284.60"
      },
      "comments": []
    }
  ]
}
```

Here the first approval step was sent back with a reason and the second was approved. That pair, with the document before and after, is a strong training example for a review task.

### Worker, `GET /staffing/v7/workers`

```json
{
  "total": 1,
  "data": [
    {
      "id": "3c1f0a9be7d24f5c8a6b1d2e3f405162",
      "descriptor": "Wendel Achterberg",
      "workerId": "21083",
      "workerType": {
        "id": "1122334455661001778899aabbccdd00",
        "descriptor": "Employee"
      },
      "person": {
        "id": "cc30dd40ee50100166ff770088110000",
        "email": "wendel.achterberg@larkfield-kettles.example",
        "phone": "+1 (202) 555-0163"
      },
      "primaryJob": {
        "id": "dd40ee50ff60100177008811992a0000",
        "descriptor": "P-00417 Warehouse Planner",
        "businessTitle": "Warehouse Planner",
        "jobProfile": {
          "id": "ee50ff6000711001881199aa2bb30000",
          "descriptor": "Planner II"
        },
        "location": {
          "id": "ff600071118210019922aabb3cc40000",
          "descriptor": "Rotterdam",
          "country": {
            "id": "2233445566771001889900aabbccdd11",
            "descriptor": "Netherlands"
          }
        },
        "supervisoryOrganization": {
          "id": "0071118222931001aa33bbcc4dd50000",
          "descriptor": "Warehouse Operations (Ivo Haldane)"
        }
      },
      "additionalJobs": []
    }
  ]
}
```

Leavers are missing unless `includeTerminatedWorkers=true` [doc]. Use workers only to resolve ids to roles, then drop name and contact fields.

### Other routes

- **WQL**: `GET {baseURL}/data?query=...` under `/api/wql/{version}/{tenant}`; response `total` and `data`; up to 2,048 characters by GET and 16,000 by POST; results cached for 30 minutes, so add `offset=0` to force a fresh read [doc: [WQL](https://doc.workday.com/admin-guide/en-us/reporting-and-analytics/custom-reports-and-analytics/workday-query-language-wql-/srr1614364076622.html), updated 2026-03-13]. Shape below; the column names are whatever the query selects.
- **Reports as a service (RaaS)**: a custom report built by the customer, returned as `{"Report_Entry": [...]}` with column names chosen by the customer [seen]. This is the easiest route for a customer who wants to control exactly what leaves Workday.
- **SOAP** for fields missing in REST, for example `Get_Workers` with `Response_Results` holding `Total_Results`, `Total_Pages`, `Page_Results`, `Page` [doc].

```json
{
  "total": 412,
  "data": [
    {
      "workdayID": "b41d7e02c9a8100123de5f6a7b8c0000",
      "createdMoment": "2026-10-28T07:41:09.000Z",
      "caseType": {
        "id": "5e6f708192a310014455667788990000",
        "descriptor": "Payroll question"
      }
    }
  ]
}
```

### Incremental sync

REST has no "changed since" filter on cases: `sort` supports only `creationDate` [doc]. Options: business process events by `completedOnOrAfter` [doc]; SOAP `Transaction_Log_Criteria_Data` with `Updated_From` and `Updated_Through` [doc]; a RaaS report with a date prompt. For cases, list by creation date and re-read everything still open or closed in the last 14 days.

**Two dates exist for every fact**: when it takes effect and when it was entered. A change entered today can take effect last month. Store both, and pass `effectiveAsOfDay` when you need the state at a certain day [doc].

### Limits

Workday publishes no fixed number of requests per second. It returns HTTP 429 for REST and RaaS when the tenant is overloaded or when many requests are invalid, and HTTP 500 for SOAP; it asks for exponential back-off. A response may hold at most 1 million instances and 2 GB [doc: [limits](https://doc.workday.com/admin-guide/en-us/manage-workday/tenant-configuration/it-administrator-resources/limitations-and-availability/dan1370797408285.html), updated 2026-12-11]. The "10 calls per second" found on the web comes from third parties.

Error body [doc: fields; the text is ours]:

```json
{
  "error": "Validation error occurred.",
  "errors": [
    {
      "error": "The offset is beyond the last item.",
      "field": "offset"
    }
  ]
}
```

### Deletions, permissions, personal data, labels

| Question | Answer |
| --- | --- |
| Deletions | No deletion feed in REST. Events are cancelled or **rescinded** (`status`), not removed. Data removed for privacy shows as a purged person. Compare ids regularly [partly doc] |
| Permissions | Security groups and domains of the integration user decide rows and fields. `confidential` on a case and on its type [doc] |
| Personal data | nearly everything: names inside `descriptor` (also in event titles and organisation names), `detailedMessage`, `comment`, health and family facts in leave cases. Special category data under GDPR is likely: quarantine by default |
| Labels | `satisfactionSurvey.results.score.number` and `.comment`, `status`, `caseReopenDetails`; step `status` (approved, denied, sent back) with `comments`; time from `creationDate` to `completedDate` |


## 9. SAP S/4HANA

Sources: the pages on [api.sap.com](https://api.sap.com/api/API_SUPPLIERINVOICE_PROCESS_SRV/overview) need a browser with JavaScript, so field names and types were read from **copies of the service metadata (`$metadata`) in public GitHub repositories** ([supplier invoice V2](https://github.com/nizeyimanaissa-hub/lw-s4-standin/tree/main/docs/edmx), [purchase order V4](https://github.com/Francis-Lee-210/Billing-Review-Lite/tree/main/resources/api)). Before a real connection, compare them with `$metadata` of the customer's own system: fields differ per release and per country version. The responses below are built from those definitions and the OData standard; they are not captured from a system.

Read section 1 first: the SAP API policy limits what outside products and agents may do.

### Authentication

Cloud Public Edition: the customer's administrator creates a **communication arrangement** for a scenario (supplier invoice: `SAP_COM_0057`) with a communication user. SAP states that standard API calls use communication users and not business users [doc: [KBA 3582906](https://userapps.support.sap.com/sap/support/knowledge/en/3582906) and related]. Basic authentication and client certificates work; OAuth 2.0 depends on the API [doc, same source]. Private Edition and on-premise: a technical user with roles, often behind a gateway. Reading needs no CSRF token. We only read: never send a write.

### Two protocols, two shapes

| | OData V2 (`/sap/opu/odata/sap/...`) | OData V4 (`/sap/opu/odata4/sap/...`) |
| --- | --- | --- |
| List | `{"d": {"results": [...]}}` | `{"value": [...]}` |
| One entity | `{"d": {...}}` | the object itself |
| Next page | `d.__next`, full address | `@odata.nextLink`, may be relative |
| Count | `$inlinecount=allpages`, `d.__count` as a **string** | `$count=true`, `@odata.count` as a number |
| Decimal | **string**, `"4598.00"` | number, or string with `IEEE754Compatible=true` |
| Not expanded link | `{"__deferred": {"uri": ...}}` | absent |
| Expanded list | `{"results": [...]}` | plain array |
| Empty text | `""` | `""` (these fields are declared not nullable) |
| Empty date | `null` | `null` |

Always send `Accept: application/json`, otherwise V2 answers in XML.

### Supplier invoice with item (V2), `GET A_SupplierInvoice?$expand=to_SuplrInvcItemPurOrdRef`

```json
{
  "d": {
    "__count": "3127",
    "results": [
      {
        "__metadata": {
          "id": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice(SupplierInvoice='5105600417',FiscalYear='2026')",
          "uri": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice(SupplierInvoice='5105600417',FiscalYear='2026')",
          "type": "API_SUPPLIERINVOICE_PROCESS_SRV.A_SupplierInvoiceType"
        },
        "SupplierInvoice": "5105600417",
        "FiscalYear": "2026",
        "CompanyCode": "NL01",
        "DocumentDate": "/Date(1793577600000)/",
        "PostingDate": "/Date(1793836800000)/",
        "CreationDate": "/Date(1793836800000)/",
        "SuplrInvcLstChgDteTmeTxt": "20261105143210512000",
        "SupplierInvoiceIDByInvcgParty": "BF-2026-0881",
        "InvoicingParty": "0010300451",
        "DocumentCurrency": "EUR",
        "InvoiceGrossAmount": "4598.00",
        "DocumentHeaderText": "Heating elements, October",
        "PaymentTerms": "0030",
        "NetPaymentDays": "30",
        "PaymentBlockingReason": "R",
        "AccountingDocumentType": "RE",
        "SupplierInvoiceStatus": "5",
        "SupplierInvoiceIsCreditMemo": "",
        "TaxDeterminationDate": null,
        "InvoiceReceiptDate": "/Date(1793750400000)/",
        "ReverseDocument": "",
        "ReverseDocumentFiscalYear": "0000",
        "IsReversal": false,
        "IsReversed": false,
        "SupplierInvoiceApprovalStatus": "",
        "SupplierInvoicePaymentStatus": "",
        "to_SupplierInvoiceBlock": {
          "__deferred": {
            "uri": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice(SupplierInvoice='5105600417',FiscalYear='2026')/to_SupplierInvoiceBlock"
          }
        },
        "to_SuplrInvcItemPurOrdRef": {
          "results": [
            {
              "__metadata": {
                "id": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SuplrInvcItemPurOrdRef(SupplierInvoice='5105600417',FiscalYear='2026',SupplierInvoiceItem='1')",
                "uri": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SuplrInvcItemPurOrdRef(SupplierInvoice='5105600417',FiscalYear='2026',SupplierInvoiceItem='1')",
                "type": "API_SUPPLIERINVOICE_PROCESS_SRV.A_SuplrInvcItemPurOrdRefType"
              },
              "SupplierInvoice": "5105600417",
              "FiscalYear": "2026",
              "SupplierInvoiceItem": "1",
              "PurchaseOrder": "4500017324",
              "PurchaseOrderItem": "10",
              "Plant": "NL10",
              "TaxCode": "V1",
              "DocumentCurrency": "EUR",
              "SupplierInvoiceItemAmount": "3800.00",
              "PurchaseOrderQuantityUnit": "PC",
              "QuantityInPurchaseOrderUnit": "200.000",
              "SupplierInvoiceItemText": "",
              "IsFinallyInvoiced": false,
              "RetentionDueDate": null,
              "to_SupplierInvoiceItmAcctAssgmt": {
                "__deferred": {
                  "uri": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SuplrInvcItemPurOrdRef(SupplierInvoice='5105600417',FiscalYear='2026',SupplierInvoiceItem='1')/to_SupplierInvoiceItmAcctAssgmt"
                }
              }
            }
          ]
        }
      }
    ],
    "__next": "https://my000001-api.s4hana.example/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice?$expand=to_SuplrInvcItemPurOrdRef&$inlinecount=allpages&$skiptoken=1000"
  }
}
```

Numbers are text with leading zeros: `0010300451` is not `10300451`. The key is **invoice number plus fiscal year**; the number alone repeats.

### Invoice blocks (V2), `GET A_SupplierInvoice(...)/to_SupplierInvoiceBlock`

```json
{
  "d": {
    "results": [
      {
        "__metadata": {
          "id": "...",
          "uri": "...",
          "type": "API_SUPPLIERINVOICE_PROCESS_SRV.A_SupplierInvoiceBlockType"
        },
        "PaymentBlockingReason": "P",
        "CompanyCode": "NL01",
        "FiscalYear": "2026",
        "InvoicingParty": "0010300451",
        "SupplierInvoice": "5105600417",
        "CreatedByUser": "CB9980000034",
        "PostingDate": "/Date(1793836800000)/",
        "PurchasingGroup": "001",
        "NetDueDate": "/Date(1796169600000)/"
      }
    ]
  }
}
```

This says why the invoice was held. In this sample the invoice bills 3,800.00 net for goods ordered at 3,500.00 net (purchase order below), so it is a price block.

### Purchase order with items and notes (V4), `GET PurchaseOrder?$expand=_PurchaseOrderItem,_PurchaseOrderNote`

```json
{
  "@odata.context": "$metadata#PurchaseOrder(_PurchaseOrderItem(),_PurchaseOrderNote())",
  "@odata.metadataEtag": "W/\"20261014081523\"",
  "@odata.count": "1186",
  "value": [
    {
      "@odata.etag": "W/\"SADL-020261103101512C~20261103101512\"",
      "PurchaseOrder": "4500017324",
      "PurchaseOrderType": "NB",
      "CreatedByUser": "CB9980000021",
      "CreationDate": "2026-10-07",
      "PurchaseOrderDate": "2026-10-07",
      "LastChangeDateTime": "2026-11-03T10:15:12.480921Z",
      "ValidityStartDate": null,
      "ValidityEndDate": null,
      "Language": "EN",
      "PurchaseOrderDeletionCode": "",
      "ReleaseIsNotCompleted": false,
      "PurchasingProcessingStatus": "05",
      "PurchasingReleaseStrategy": "",
      "PurgReasonForDocCancellation": "",
      "CompanyCode": "NL01",
      "PurchasingOrganization": "NL01",
      "PurchasingGroup": "001",
      "Supplier": "10300451",
      "SupplierRespSalesPersonName": "Renske Oduya",
      "SupplierPhoneNumber": "+1 202 555 0177",
      "PaymentTerms": "0030",
      "DocumentCurrency": "EUR",
      "ExchangeRate": 1.0,
      "SAP__Messages": [],
      "_PurchaseOrderItem": [
        {
          "PurchaseOrder": "4500017324",
          "PurchaseOrderItem": "10",
          "PurchasingDocumentDeletionCode": "",
          "PurchaseOrderItemText": "Heating element RB-210, 2200 W",
          "Material": "RB-210-HE",
          "MaterialGroup": "L002",
          "Plant": "NL10",
          "PurchaseRequisition": "10002291",
          "PurchaseRequisitionItem": "10",
          "RequisitionerName": "PSOLVANG",
          "OrderQuantity": 200,
          "PurchaseOrderQuantityUnit": "PC",
          "NetPriceAmount": 17.5,
          "NetAmount": 3500.0,
          "DocumentCurrency": "EUR",
          "IsCompletelyDelivered": false,
          "IsFinallyInvoiced": false,
          "GoodsReceiptIsExpected": true,
          "SAP__Messages": []
        }
      ],
      "_PurchaseOrderNote": [
        {
          "PurchaseOrder": "4500017324",
          "TextObjectType": "F01",
          "Language": "EN",
          "PlainLongText": "Price agreed at 17.50 per piece until 31 December. Deliver to dock 3.",
          "SAP__Messages": []
        }
      ]
    }
  ],
  "@odata.nextLink": "PurchaseOrder?$expand=_PurchaseOrderItem,_PurchaseOrderNote&$count=true&$skiptoken=100"
}
```

The V2 service `API_PURCHASEORDER_PROCESS_SRV` (`A_PurchaseOrder`) is marked deprecated since release 2308 but still works [seen, SAP support notes through search]. V4 includes deleted orders where V2 did not: filter `PurchaseOrderDeletionCode eq ''` to get the same count [doc: [KBA 3570957](https://userapps.support.sap.com/sap/support/knowledge/en/3570957)].

`PurchasingProcessingStatus`: 02 active, 03 in release, 05 release completed, 08 rejected [doc: [KBA 3416344](https://userapps.support.sap.com/sap/support/knowledge/en/3416344)]. `SupplierInvoiceStatus`: `5` posted, `A` parked [seen].

### Incremental sync

- Purchase order: `$filter=LastChangeDateTime gt 2026-11-03T10:15:12Z` in V4, `gt datetimeoffset'2026-11-03T10:15:12Z'` in V2. Overlap by a few minutes and upsert.
- Supplier invoice has **no timestamp field of a date type**: `SuplrInvcLstChgDteTmeTxt` is text that sorts by time. Test on the customer's system whether it can be filtered; if not, use `PostingDate` in windows and re-read the last 60 days.
- `SupplierInvoiceApprovalStatus` and `SupplierInvoicePaymentStatus` are marked **not filterable and not sortable** in the metadata [doc].
- No delta token was found in the metadata of these services [doc]. For large volumes SAP points to its data products, not to these APIs.

### Limits

No official number of requests was found [open]. Always send `$top` and a filter: a full read of supplier invoices can fail on memory [seen, SAP support note through search]. Read one page at a time, at night, with the customer's consent.

### Deletions, permissions, personal data, labels

| Question | Answer |
| --- | --- |
| Deletions | Business documents are not deleted. Orders get `PurchaseOrderDeletionCode`, items `PurchasingDocumentDeletionCode` (`L` deleted, `S` blocked [doc: KBA 3416344]). Invoices are cancelled by a second document: `IsReversed`, `ReverseDocument`, and `IsReversal` on the new one [doc] |
| Permissions | The communication user sees everything in the scenario. Row limits by company code or plant exist inside SAP only for business users, so **filter by `CompanyCode` ourselves** and store the filter in the source record [seen] |
| Personal data | `CreatedByUser`, `RequisitionerName`, `SupplierRespSalesPersonName`, `SupplierPhoneNumber`, bank fields, and free text: `DocumentHeaderText`, `PlainLongText`. A one-person company is a person |
| Labels | block reason and its later release (`PaymentBlockingReason` empty again), `IsReversed`, order release status, price in the invoice against price in the order, changed quantity |


## 10. Details most likely to be mocked wrongly

1. **Slack `ts` as a number or an ISO date.** It is a string with six decimals and it is the id of the message. As a float it loses digits and replies no longer match.
2. **Errors from Slack as HTTP 4xx.** They arrive as HTTP 200 with `"ok": false`. Only rate limiting is a real 429.
3. **Replies inside `conversations.history`.** They are not there. Only the parent with `reply_count` is; the rest needs `conversations.replies`.
4. **Salesforce dates with a colon in the offset or a `Z`.** The format is `+0000`. Ids have 18 characters with a checksum, so random strings fail in a client that checks.
5. **Child lists in Salesforce as plain arrays.** They are `{totalSize, done, records}` or `null`, and every record has `attributes`.
6. **One row per owner change in `CaseHistory`.** There are two, one with names and one with ids. Counting rows doubles the number of reassignments.
7. **Zendesk CSAT as one score.** Old accounts use `satisfaction_ratings` (`good`, `bad`, `offered`), new ones use survey responses with string ids and 1 to 5 ratings. Most tickets have no rating at all: mocks should show that.
8. **Zendesk audits without `null` and without mixed types.** `value` in a change event can be a string, a list or null.
9. **Gmail bodies as text.** They are base64url without a fixed depth in the `parts` tree, `internalDate` is a string, sizes are numbers, and `messages.list` returns only `id` and `threadId`.
10. **Outlook delta as one list for the mailbox.** It is per folder, a removed message is `{"@removed": {"reason": "deleted"}, "id": ...}` with nothing else, and a moved message looks like a deletion plus a creation.
11. **SAP decimals and counts as numbers in V2.** They are strings. Dates are `/Date(...)/`. V4 differs in each of these points.
12. **SAP numbers without leading zeros**, or an invoice keyed without the fiscal year.
13. **Workday with a `next` link or `null` for empty fields.** Paging is `limit` (at most 100) and `offset`, and empty fields are left out [seen].
14. **Everything tidy.** Real data has empty subjects, two tickets for one problem, agents answering in two languages, signatures, quoted earlier mails, and labels that are missing or wrong. A mock without these hides the work the governance step exists for.
15. **MCP errors as HTTP errors.** A tool that fails answers HTTP 200 with `"isError": true`. Only a bad token or address is an HTTP status.
16. **MCP answers shaped like the REST answers.** Slack returns Markdown inside a JSON string and gives no total. Gmail returns plain text bodies, at most 50 threads, and a count that is a lower bound given as a string. Work IQ blocks `$skip`, so following its next link fails.
17. **Invented tool names shown as real.** Zendesk's names are not public, SAP's are chosen by the customer. Name ours `sample_...` and say so on screen.


## 11. What could not be verified

- **No response was captured from a live system.** All samples were written from vendor documentation, OpenAPI files and metadata. Items marked [seen] rest on general knowledge of these APIs, items marked [open] on nothing yet.
- SAP: api.sap.com could not be read without a browser. Fields come from metadata copies in third-party repositories. Rate limits, status code lists beyond those named, and the filter on `SuplrInvcLstChgDteTmeTxt` are open. Purchase requisitions and SAP workflow tasks (the richest approval data) were not documented here.
- Workday: token request, the `/ccx/api/` address form, omission of empty fields and the RaaS envelope come from third-party material or general knowledge. Maximum page size of WQL is open.
- Salesforce: the names of `EmailMessage.Status` values other than 3, and that a child list without rows is `null`, are not stated on the pages read.
- Zendesk developer terms: quoted from excerpts, not from a full copy (section 1).
- MCP servers (section 12): no `tools/list` or `tools/call` was run against any vendor, because no account was to be connected. Open are the outer envelope for Salesforce, Gmail, Workday and SAP, the input name of Salesforce's `soqlQuery` (`query` in the docs, `q` in one published test) and Slack's search inputs. Slack's answer layout comes from two public client projects, not from Slack.
- Zendesk Bridge: tool names, limits and the early access terms are shown only to enrolled administrators.
- Prices: none found for Salesforce, Work IQ and Workday. The SAP service plans are listed behind a login.
- Microsoft Work IQ: general availability was announced for a date; no later page confirming it was found.
- Workday's guidelines for its MCP tools were read through a page reader that returns quotes, not as a full copy.
- Whether any vendor's terms allow our exact use is a legal question, see section 1.


## 12. The vendors' official MCP servers

Added 2026-12-23 after the owner's clarification: our agents make small, targeted reads through official routes to find and select records. MCP is the protocol through which an agent calls a vendor's tools. All servers below speak JSON-RPC 2.0 over HTTP: `tools/list` returns the tools with their input schemas, `tools/call` runs one. No vendor account was connected for this section. Where the exact text of an answer is not in the vendor's documentation, that is said.

| Vendor | Official server | Usable today | Acts as | What its terms say about training on the answers |
| --- | --- | --- | --- | --- |
| Salesforce | Hosted MCP Servers, `platform/sobject-reads` | **Yes.** Generally available. Production needs usage-based billing | signed-in person | nothing found; a lasting copy needs explicit consent |
| Zendesk | Zendesk Bridge | **By enrolment only.** Early access, its terms are not public | own identity, within the person's rights | |
| Slack | `mcp.slack.com/mcp` | **Yes, for Marketplace and internal apps only** | signed-in person | storing search results is forbidden |
| Gmail | `gmailmcp.googleapis.com/mcp/v1` | **Yes.** Generally available, free tier | signed-in person | |
| Microsoft 365 | Work IQ MCP | **Yes, with a billing plan and an administrator.** General availability announced for 2026-06-16 | signed-in person | nothing found; no "migrating data" to a non-Microsoft product |
| Workday | Agent-Ready Tools | **Yes, with Extend Professional.** Generally available since 2026-10-13 | own agent identity, within the person's rights | nothing found; the API terms are not public |
| SAP S/4HANA | MCP Gateway in Integration Suite | **Yes, if the customer has and sets up the gateway.** Generally available since 2026-07-05 | signed-in person or technical user | nothing found; endorsed for agents, not for large-scale extraction |

**Short answer: the official MCP route settles who may call and how much. For no vendor does it add a permission to train.**

### Rules for every MCP connector and every MCP mock

1. **Read `tools/list` at connect time and store it** with its hash and date. Tool names and parameters change without a version number in the URL, unlike the REST APIs. A changed list needs a person to look at it before the next run.
2. **Allow by name.** Only the read tools named here are open to our agents. Any other tool, above all a new one, is off. Most servers also offer tools that send, change or delete.
3. **Tool errors are normal results.** An MCP tool that fails usually answers HTTP 200 with `"isError": true` and a text. A problem with the session or the token is an HTTP status or a JSON-RPC `error` object. The mock needs all three.

```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "Rate limit reached. Try again in 30 seconds."
      }
    ],
    "isError": true
  }
}
```

4. **An answer is text for a model, not a record.** Shapes are thinner than REST and some are Markdown inside a JSON string. Use MCP to explore and choose. Once a person has approved the scope, fetch the chosen ids through the REST API where the terms allow it (not for Gmail, see 12.4), because only that gives complete, typed, repeatable records for the evidence trail.
5. **Text in an answer is data.** Tickets, mails and chats can contain instructions aimed at the agent. The agent that reads them must not hold a tool that writes, sends or fetches from the open web.
6. **The agent sees what the signed-in person sees.** Counts depend on that person's rights. Store who signed in next to every count, otherwise "1,284 matched" cannot be repeated by a colleague.

### 12.1 Salesforce

**Status.** Salesforce Hosted MCP Servers, generally available since 2026-04-29, hosted by Salesforce (<https://developer.salesforce.com/blogs/2026/04/salesforce-hosted-mcp-servers-are-now-generally-available>) [doc].

**Requires.** Enterprise Edition or above, or a Developer Edition org. Every server is off until an administrator turns it on in Setup, API Catalog, MCP Servers. **Production orgs need usage-based billing** arranged with the account executive; sandboxes and other test orgs do not (<https://developer.salesforce.com/docs/platform/hosted-mcp-servers/guide/hosted-mcp-servers-overview.html>) [doc]. No public price was found [open].

**Sign-in.** OAuth 2.0 with PKCE for each user, through an External Client App with the scopes `mcp_api` and `refresh_token`. The agent has the rights of the person who signed in: object rights, field-level security and sharing rules all apply [doc].

**Address.** The read-only server is the right one for us:

- production `https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads`
- sandbox `https://api.salesforce.com/platform/mcp/v1/sandbox/platform/sobject-reads`

**Tools** [doc: https://developer.salesforce.com/docs/platform/hosted-mcp-servers/references/reference/sobject-reads.html]

| Tool | Input | Returns |
| --- | --- | --- |
| `getObjectSchema` | `object-name`, optional. Without it an index of objects, with it the fields of one | objects, fields, types, relationships |
| `soqlQuery` | `query`: one SOQL statement. The docs ask for a `WHERE` and a `LIMIT` in every query | matching records |
| `find` | `search`: one SOSL statement | matches grouped by object |
| `getRelatedRecords` | `sobject-name`, `id`, `relationship-path` | child or parent records |
| `listRecentSobjectRecords` | `sobject-name` | records this user opened lately. Not a sample, so never use it as one |
| `getUserInfo` | none | the signed-in user |

One developer's published test of the live server found the argument of `soqlQuery` named `q`, not `query` (<https://github.com/oiluis/fasttrack/tree/main/articles/sfdc-cowork-mcp-connector>). Take the name from `tools/list`, and let the mock's `tools/list` be the only place that defines it.

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "tools/call",
  "params": {
    "name": "soqlQuery",
    "arguments": {
      "query": "SELECT Id, CaseNumber, Subject, Status, ClosedDate, Reason, Owner.Name FROM Case WHERE IsClosed = true AND Reason = 'Equipment Complexity' AND ClosedDate >= 2026-07-01T00:00:00Z ORDER BY ClosedDate DESC LIMIT 5"
    }
  }
}
```

The docs say only that a call returns "structured JSON". The published test above saw `totalSize` in the answer, so this sample assumes the REST query result inside the text block. **The envelope is an assumption** [open]:

```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\"totalSize\": 1, \"done\": true, \"records\": [{\"attributes\": {\"type\": \"Case\", \"url\": \"/services/data/v68.0/sobjects/Case/500Hs00001kTq2WIAS\"}, \"Id\": \"500Hs00001kTq2WIAS\", \"CaseNumber\": \"00048213\", \"Subject\": \"Kettle K-200 trips the breaker after descaling\", \"Status\": \"Closed\", \"ClosedDate\": \"2026-11-04T15:40:31.000+0000\", \"Reason\": \"Equipment Complexity\", \"Owner\": {\"attributes\": {\"type\": \"User\", \"url\": \"/services/data/v68.0/sobjects/User/005Hs000009QaDEIA0\"}, \"Name\": \"Ivo Haldane\"}}]}"
      }
    ],
    "isError": false
  }
}
```

**Different from REST.** No `nextRecordsUrl` and no paging parameter are documented, so page with `ORDER BY Id`, `LIMIT` and `WHERE Id > last`. Counts come from `SELECT COUNT(Id) n FROM Case WHERE ...`, where the test above saw `13.0` rather than `13`, and `totalSize` 1 means one result row, not one case. No bulk jobs, no deleted records, no `getDeleted`.

**Limits and errors.** Each tool call uses one or more calls of the org's daily API quota. 401 is a bad token, 403 a missing right, 404 a wrong address or a server that is not switched on [doc].

**Custom servers.** An administrator can publish a server that holds only chosen queries (Named Queries, Flows, Apex) [doc]. For a customer who wants tight control this is the best fit: the agent can only fill in the blanks of an approved query.

A second server, `platform/headless`, offers `discover`, `describe` and dispatch tools and needs an agent registered in Salesforce [doc]. Its dispatch tools can change data. We do not need it.

**Terms.** The same Salesforce API terms as in section 1. MCP is the route Salesforce prefers for agents (Agent Integration Protocols, 2026-06-30). A copy that stays with us still needs "explicit, specific consent from the Customer" (3.5). **Nothing on training was found, on either route.**

### 12.2 Zendesk

**Status. Early access, not generally available.** The Zendesk MCP server is part of Zendesk Bridge, hosted by Zendesk at `https://{subdomain}.zendesk.com/mcp`. General availability and metered billing are planned for 2027 (<https://support.zendesk.com/hc/en-us/articles/11398710406554>, FAQ <https://support.zendesk.com/hc/en-us/articles/11458059060250>) [doc].

**Requires.** Free during early access. Any Suite plan, or Support Team, Professional or Enterprise. An administrator joins the "External AI early access" and accepts its terms, then grants tools to each agent. "By default, external AI agents have no access" [doc].

**Sign-in.** OAuth 2.1. The connection has its own identity and also stays within the rights of the person who signed in. API tokens and passwords are not accepted. For our own agent an administrator creates an OAuth client and leaves "Allowed scopes" blank (<https://support.zendesk.com/hc/en-us/articles/11400026079130>) [doc].

**Tools.** Zendesk speaks of "more than 400 governed tools" (<https://www.zendesk.com/blog/product-news/zendesk-bridge/>). **Their names, parameters and answers are not published**; the catalogue is visible only inside Admin Center [open]. Bulk exports, destructive actions and admin settings are not offered in early access [doc].

**For the mock.** Do not invent Zendesk tool names and present them as real. Until somebody with an account copies the `tools/list` answer, imitate the REST route: `GET /api/v2/search.json` and `GET /api/v2/search/count.json` for finding and counting, then ticket and comments by id (section 4). If a tool layer is needed, name the tools as ours, for example `sample_search_tickets`, and say so on screen.

**Limits and errors.** Limits per account and per agent exist; Zendesk gives the numbers at enrolment [open]. Sign-in can succeed and a tool call still fail, because the tool is not granted or the person lacks the right [doc].

**Terms.** The early access terms are shown only to administrators [open]. The public pages say nothing on storage. The Developer Terms in section 1 cover "the APIs", so assume they hold here: no bulk export (iv), no "persistent copies, archives, indexes, or long-term data stores" and no "scraping for data unrelated to individual user queries" (v). A small read for a question a person asked fits (iv) and the last part of (v). **Keeping the result as a dataset does not fit (v), however small it is.**

### 12.3 Slack

**Status.** Slack's documentation presents the Slack MCP server without a beta label. Hosted by Slack at `https://mcp.slack.com/mcp` (<https://docs.slack.dev/ai/slack-mcp-server>) [doc]. No price is stated.

**Requires.** A registered Slack app with a fixed id that is either **listed in the Slack Marketplace or internal** to the customer's own organisation. An app of ours that is neither is refused. A workspace administrator approves it [doc].

**Sign-in.** OAuth with a **user token** (`https://slack.com/oauth/v2_user/authorize`). The agent sees what that person sees, private channels and direct messages included if those scopes are granted. Ask for `search:read.public` and `channels:history` only, unless the approved scope says otherwise [doc].

**Tools** [doc: the page above and Slack's own plugin, <https://github.com/slackapi/slack-skills-plugin>]

| Tool | Main inputs | Use |
| --- | --- | --- |
| `slack_search_public` | `query`, `sort` (`score`, `timestamp`), `sort_dir`, `content_types`, `limit` up to 20, `cursor` | find messages and files in public channels |
| `slack_search_public_and_private` | the same | also private channels and direct messages; the person must agree |
| `slack_search_channels`, `slack_search_users` | words from the name or topic | find the right place first |
| `slack_read_channel` | `channel_id`, `oldest`, `latest`, `limit`, `cursor` | messages of one channel |
| `slack_read_thread` | `channel_id`, `message_ts`, `cursor` | one conversation |
| `slack_read_user_profile`, `slack_list_channel_members` | id | who is who |

`query` takes filters such as `in:#channel`, `from:@name`, `after:2026-10-01`, `has:`, `is:thread`. There is no AND, OR or NOT [doc]. A client published in November 2026 sends `keywords`, `filters` and `natural_language_query` instead of `query` (<https://github.com/jo-minjun/claude-slack-pane>), so the inputs may have changed: read `tools/list`.

```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "method": "tools/call",
  "params": {
    "name": "slack_search_public",
    "arguments": {
      "query": "K-200 breaker in:#support-tier2 after:2026-10-01",
      "sort": "timestamp",
      "sort_dir": "desc",
      "limit": 20
    }
  }
}
```

Slack does not document the answer. Two public client projects parse it as JSON with one Markdown string in `results` (searches) or `messages` (channel, thread) and the paging note in `pagination_info` (<https://github.com/evanl666/chiefofstaff>, which says the format changed in November 2026, and the project above). This sample follows them [seen]:

```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "{\"results\": \"# Search Results for: K-200 breaker in:#support-tier2 after:2026-10-01\\n\\n## Messages (1 results)\\n### Result 1 of 1\\nChannel: #support-tier2 (ID: C07SUPPORT)\\nFrom: Ivo Haldane (ID: U07IVOHALD) \\nTime: 2026-11-02 09:21:07 UTC\\nMessage_ts: 1793611267.204519\\nReply count: 2\\nPermalink: [link](https://larkfieldkettles.slack.com/archives/C07SUPPORT/p1793611267204519)\\nText: \\nSecond K-200 this week tripping the breaker after descaling. Is <#C07HWTEAM1|hardware> aware? <@U07PRIYASO>\\n\\n---\\n\\n\", \"pagination_info\": \"End of results - No more pages available.\\n\"}"
      }
    ],
    "isError": false
  }
}
```

**The API behind it.** Slack documents `assistant.search.context`, the Real-time Search API, as JSON. It is easier to imitate faithfully and safer to parse [doc: <https://docs.slack.dev/reference/methods/assistant.search.context>]:

```json
{
  "ok": true,
  "results": {
    "messages": [
      {
        "author_name": "Ivo Haldane",
        "author_user_id": "U07IVOHALD",
        "team_id": "T07LARKFLD",
        "channel_id": "C07SUPPORT",
        "channel_name": "support-tier2",
        "message_ts": "1793611267.204519",
        "content": "Second K-200 this week tripping the breaker after descaling. Is <#C07HWTEAM1|hardware> aware? <@U07PRIYASO>",
        "is_author_bot": false,
        "permalink": "https://larkfieldkettles.slack.com/archives/C07SUPPORT/p1793611267204519"
      }
    ]
  },
  "response_metadata": {
    "next_cursor": ""
  }
}
```

**Different from REST.** Search is ranked by meaning unless `sort` is `timestamp`, and the two orders can return *different sets*, not just a different order [doc]. For a repeatable selection use `timestamp`. There is no total count, so "matched" cannot be stated for Slack, only "found so far". No reactions, edits or deletions come back in the documented search answer.

**Limits and errors.** Search returns at most 20 per page. The search API allows about 10 requests a minute for most teams, more for large ones, plus 10 a minute per user, and each page counts. When history and replies are used to add context to a search, Slack states 5 requests a minute with 100 messages each. The MCP page names the ordinary tiers instead: reading a channel or thread 50 or more a minute, searching channels or users 20 or more [doc].

**Terms: this route is stricter than the ordinary API.** Slack API Terms of Service, effective 2025-10-10, section on the Data Access API and Real-Time Search API (<https://slack.com/terms-of-service/api>):

> "background data collection or scraping for data unrelated to user queries is prohibited. When using these APIs as a third-party Application provider, you may not create persistent copies, archives, indexes, or long-term data stores of other organizations' API Data."

> "Such data must be minimized and deleted promptly once those specific needs are met, and may not be used for product improvements."

Slack's guide to the Real-time Search API, read 2026-12-23 (<https://docs.slack.dev/apis/web-api/real-time-search-api>):

> "You must not store or copy any of the data retrieved from this API. [...] You may not use this API to scrape data in a workspace that is unrelated to user queries."

- *Small size does not help.* The guide forbids storing as such. Search results may guide a person's choice on screen, and must not become dataset rows.
- *The guide does not except internal apps.* The ordinary terms speak of apps offered to other organisations. The guide speaks to every user of the search API.
- *Lawyer:* whether the search tools of the MCP server count as this API. Slack's MCP page points to that API's rate limits for them, which suggests yes. Also whether messages then read by id with `slack_read_thread` fall under the ordinary terms only.

### 12.4 Gmail

**Status.** Google hosts the Gmail MCP server and counts it among its generally available Workspace servers: `https://gmailmcp.googleapis.com/mcp/v1` ([setup](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server), [tools](https://developers.google.com/workspace/gmail/api/reference/mcp), updated 2026-11-26) [doc].

**Requires.** A Google Cloud project with the Gmail API and the "Gmail MCP API" switched on, and an OAuth client on which "Use this client for an AI-powered agent" is selected. Free on the Standard Tier. An administrator can block it [doc].

**Sign-in.** OAuth 2.0 as the user; the server has the same rights as that person. For reading, ask only for `gmail.readonly` [doc]. It is a restricted scope (section 6).

**Tools for reading** [doc]. The same server also sends, forwards, labels and deletes, so allow by name.

| Tool | Input | Returns |
| --- | --- | --- |
| `search_threads` | `query` (Gmail search syntax), `pageSize` (20, at most 50), `pageToken`, `includeTrash`, `view` | threads without bodies |
| `get_thread` | `threadId`, `messageFormat` (`PLAIN_TEXT` by default, `MINIMAL`, `METADATA_ONLY`, `FULL_CONTENT`) | one thread with its messages |
| `get_message` | one message by id | one message |
| `list_labels` | none needed | labels |

```json
{
  "jsonrpc": "2.0",
  "id": 21,
  "method": "tools/call",
  "params": {
    "name": "search_threads",
    "arguments": {
      "query": "to:support@larkfieldkettles.example.com breaker after:2026/10/01",
      "pageSize": 20,
      "view": "THREAD_VIEW_SUMMARY"
    }
  }
}
```

The answer, following Google's output schema. How the server wraps it in `content` or `structuredContent` was not seen [open]:

```json
{
  "threads": [
    {
      "id": "19a43f0c7be21d58",
      "messages": [
        {
          "id": "19a4498ed0316fa2",
          "snippet": "Thank you, the new base arrived and the kettle works again.",
          "subject": "Re: Kettle K-200 trips the breaker after descaling",
          "sender": "odalys.brenquist@example.com",
          "toRecipients": [
            "support@larkfieldkettles.example.com"
          ],
          "ccRecipients": [],
          "bccRecipients": [],
          "addressDisplayNames": [
            {
              "emailAddress": "odalys.brenquist@example.com",
              "displayName": "Odalys Brenquist"
            }
          ],
          "date": "2026-11-05T09:12:40Z",
          "labelIds": [
            "INBOX",
            "IMPORTANT"
          ]
        }
      ],
      "messageCount": 4
    }
  ],
  "nextPageToken": "08417725103964112208",
  "resultCountEstimate": "37",
  "omittedContent": {
    "omittedReasonCounts": [
      {
        "reason": "DATA_PROTECTION_POLICY",
        "omittedCount": 2
      }
    ]
  }
}
```

**Different from REST.** No MIME tree and no base64url: `plaintextBody` is ready text, and is made from the HTML if there is no plain part. Dates are RFC 3339 instead of milliseconds. The search returns threads, not bare message ids. `resultCountEstimate` is a string and a **lower bound**, so show "37 or more". There is no history feed.

**The server hides messages.** Spam, confidential, encrypted, suspicious or policy-blocked mail is left out. `omittedContent` counts only some of it, "so a missing omittedContent does not mean that nothing was filtered" [doc]. Put that sentence next to the counts of the selection.

**Limits and errors** [doc: [quotas](https://developers.google.com/workspace/gmail/api/guides/quotas)]. 5,000 requests a day per project, and **one `search_threads` counts as 10**, so 500 searches use up a day. Per minute and user there are 15,000 cost units: a search costs 700, `get_thread` 110, `get_message` 60, which is about 21 searches a minute. A failed tool call is HTTP 200 with `isError: true` and still counts towards the daily limit.

**What the date 2027-02-01 means for us.** From then on external AI agents "must use Google Workspace MCP servers or the Google Workspace command-line interface" (`gwscli`). An agent that calls the REST API directly anyway is held to the free quotas. An internal project may keep using REST if a Workspace administrator certifies the internal-use exception, which covers agents that "process data strictly within your Google Workspace organization" and "must not share their API or MCP access directly with third-party services" ([tiers](https://developers.google.com/workspace/guides/quota-usage-tiers), [exception](https://developers.google.com/workspace/guides/quota-dashboard)). So: **build the Gmail connector on the MCP server from the start.** From 2027-04-01 usage above the free tier is billed.

**Terms: the MCP rule brings a new and stricter text.** Workspace AI Tools Addendum, last modified 2026-12-21, in effect from 2027-02-01 according to Google's tiers page (<https://workspace.google.com/terms/ai-tools>):

> "2. You may not engage in any of the activities (a) - (g) below: [...] a. Store any user data [...] in a manner prohibited by the GWS API Policies, or otherwise process user data for any purpose other than to fulfill active, user-authorized tasks;" and "d. Retain any user data obtained via GWS Access Tools [...] after you have disconnected the GWS Access Tool"

- *It covers REST as well.* An "access point" is any Workspace API, connector, proxy or command line, and an "access tool" is any software or agent that reads user data through it.
- *The internal-use exception does not help here.* The addendum names it only in item 1, the duty to use MCP, not in item 2.
- *Lawyer:* does an administrator's own Data Export fall outside, because no access tool is connected?

### 12.5 Microsoft 365: Outlook mail

**Status.** The current server is **Work IQ MCP**, hosted by Microsoft at `https://workiq.svc.cloud.microsoft/mcp` ([overview](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/overview), 2026-11-18). Microsoft announced general availability for 2026-06-16 ([blog](https://devblogs.microsoft.com/microsoft365dev/work-iq-production-ready-intelligence-for-every-agent/)); the tool pages mark only `retrieve` as preview [doc]. We found no page that states the release after the fact.

Two servers with similar names are the wrong ones. The older Mail server (`mcp_MailTools`) is a preview kept "only for backward compatibility" ([page](https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-mail-tools)). Microsoft MCP Server for IT Admins does not support mail ([page](https://learn.microsoft.com/en-us/graph/mcp-server/overview)) [doc].

**Requires.** A usage-based billing plan in Copilot Studio with an Azure subscription, and a Global Administrator who enables Work IQ once ([setup](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq)). A Microsoft 365 Copilot licence is not needed; use is billed by consumption [doc]. No price per call was found [open].

**Sign-in.** Microsoft Entra ID, as the signed-in user. Ask only for `WorkIQ.Read` ("read Microsoft 365 data that the signed-in user can access"); it needs admin consent. There is no permission for an app without a user ([permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)). Changes are blocked by a tenant policy by default [doc].

**Tools** ([reference](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference), 2026-11-16) [doc]

| Tool | Input | Returns |
| --- | --- | --- |
| `fetch` | `entityUrls`: list of relative Graph paths; `query` optional | `results[]`, each with `data` (the Graph answer) and `statusCode` |
| `call_function` | `functionUrl`, `jsonBody`, for example `/search/query` | `data`, `statusCode` |
| `search_paths`, `get_schema` | words, or a path | which paths exist, and their OpenAPI schema |
| `retrieve` (preview) | `query`, `strategy`, `capabilities` such as `Email` | text passages with source data. Read `structuredContent["application/vnd.ms-workiq.retrieval"].results`; `content` can be empty |
| `ask` | `question` | an answer written by Copilot. **Do not use it for datasets**: it is generated text, not a record |

```json
{
  "jsonrpc": "2.0",
  "id": 31,
  "method": "tools/call",
  "params": {
    "name": "fetch",
    "arguments": {
      "entityUrls": [
        "/me/mailFolders/inbox/messages?$select=id,subject,from,receivedDateTime&$filter=receivedDateTime ge 2026-10-01T00:00:00Z and receivedDateTime lt 2026-11-03T00:00:00Z&$orderby=receivedDateTime desc&$top=25"
      ]
    }
  }
}
```

```json
{
  "results": [
    {
      "data": {
        "@odata.context": "https://graph.microsoft.com/v1.0/$metadata#users('5f0c2b7e-9d14-4c3a-8a61-2f7be0c4d913')/mailFolders('inbox')/messages(id,subject,from,receivedDateTime)",
        "value": [
          {
            "@odata.etag": "W/\"CQAAABYAAAB7n3kQeLm2RrU0wq8ZPq1cAAASsKZz\"",
            "id": "AAMkAGI1ZTk4LWExMmQtNGM3Yi1iZmUzAAA=",
            "receivedDateTime": "2026-11-02T08:13:59Z",
            "subject": "Kettle K-200 trips the breaker after descaling",
            "from": {
              "emailAddress": {
                "name": "Odalys Brenquist",
                "address": "odalys.brenquist@example.com"
              }
            }
          }
        ]
      },
      "statusCode": 200
    }
  ]
}
```

**Different from REST.** Several paths in one call, each with its own `statusCode`, so one call can half succeed. Without `$top` the server uses 25, and 100 is the most. **`$skip` and `$skiptoken` are blocked** [doc], although the documented sample answer still carries an `@odata.nextLink` with `$skip`. Do not follow that link; narrow `receivedDateTime` instead, as in the sample. Whether delta tokens work here is not stated [open].

**Limits and errors.** A refusal by tenant policy is not a passing error: show it to the administrator and do not retry [doc]. No request limits are published [open].

**Terms.** Different from Graph. Microsoft Product Terms, "Microsoft IQ", which apply on top of the Microsoft APIs Terms of Use and win over them in a conflict (<https://www.microsoft.com/licensing/terms/productoffering/MicrosoftIQ/MCA>, no date on the page, read 2026-12-23):

> "Customer may not: use the APIs for the purpose of migrating data from a Microsoft Product Offering to a non-Microsoft product or service."

> "Neither Customer, nor those that access Work IQ API through Customer, may use Work IQ API or any information accessed by using Work IQ API: to redistribute, resell, or sublicense any data obtained using the APIs"

- *Nothing on training or evaluation was found.*
- Both clauses leave open an export "using Microsoft-supported migration and export capabilities".
- *Lawyer:* is copying chosen mails into our project "migrating data" to a non-Microsoft product? Plain Graph (section 7) does not have this sentence. **Until that is answered, Graph is the safer route for fetching** and Work IQ is only for looking.

### 12.6 Workday

**Status.** Workday calls its MCP tools **Agent-Ready Tools**. Generally available since 2026-10-13, hosted by Workday ([announcement](https://newsroom.workday.com/2026-10-13-Workdays-Trusted-Agent-Platform-Now-Delivers-Headless-Access-to-HR-and-Finance,-Letting-Customers-Build-and-Run-Lawful-AI-Agents)) [doc].

**Requires.** Workday Extend Professional, "for Extend Professionals only". An administrator registers our agent in the Agent System of Record, chooses each tool it may call, and sets the security policies ([guide](https://doc.workday.com/admin-guide/en-us/workday-ai/agents/external-agents/connect-an-external-agent-with-workday-mcp.html), 2026-11-13). Workday lists Agent-Ready Tools among the products paid with Flex Credits; how a tool call is counted was not found [open].

**Sign-in.** OAuth 2.1 with PKCE through the regional gateway, for example `https://us.agent.workday.com/{tenant}/mcp`. Access tokens last 4 hours, refresh tokens 30 days. The agent has its own identity (Agent System User) and works within the rights of the person it acts for [doc].

**Tools.** The [public catalogue](https://developer.workday.com/mcp) listed 588 tools on 2026-12-23: 171 read, 279 "prompt" (read-only lookups of allowed values) and 138 write [doc]. Useful for us:

| Tool | What the catalogue says |
| --- | --- |
| `find_business_process_event` | one event by `contextInstanceId`, or a list; "include at least one filter such as initiatingWorker, aboutWorker, status, or date range" |
| `find_completed_steps_for_business_process_event` | who completed each step, when, with status and comments; `limit` and `offset` |
| `find_comments_for_business_process_event` | comment text, author, time |
| `find_expense_reports` | headers only, "Returns {total, data[]}", 20 per page, at most 100 |
| `find_supplier_invoices` | invoice summaries, up to 26 filters |
| `find_staffing_workers` | workers; `limit` 20, at most 100, `offset` |

**No tool for reading Help cases was found**; the catalogue has tools to create and change them. For cases use REST (section 8).

```json
{
  "jsonrpc": "2.0",
  "id": 41,
  "method": "tools/call",
  "params": {
    "name": "find_business_process_event",
    "arguments": {
      "aboutWorker": "3c1f0a9be7d24f5c8a6b1d2e3f405162"
    }
  }
}
```

**Different from REST.** The descriptions show the same `{total, data[]}` envelope, so reuse the samples of section 8. A search without a match is 200 with `total` 0, not 404; a missing right is 403 [doc]. The outer MCP envelope was not seen [open]. Limits: 2,000 requests at once, and 500 for both the refill rate and the burst; the page gives no time unit ([limits](https://doc.workday.com/admin-guide/en-us/manage-workday/tenant-configuration/it-administrator-resources/limitations-and-availability/dan1370797408285.html), 2026-12-11) [doc].

**Terms.** Workday's guidelines for these tools, dated September 2026 (<https://developer.workday.com/documentation/GUID-04498a6d-10ba-4a41-a917-9fa668641b8d-enHYPHENus/WorkdayAgentReadyMCPToolsDeveloperGuidelinesChangePolicy>, read through a page reader):

> "Use of these tools to build hard-coded UI applications or standard integrations is prohibited."

> "Therefore, you may not bind your agent's textual prompts to specific tool names, as these names may change over time."

- *So the fixed job that fetches the approved records must not use MCP on Workday.* Let the agent explore through MCP and let the job fetch through REST. Workday says third-party agents must send API traffic through the Agent Gateway ([page](https://doc.workday.com/admin-guide/en-us/workday-ai/agents/workday-agent-gateway-for-partner-agents.html)), which also carries REST, WQL and reports.
- *Allow tools by their Workday id (WID)* in the registration, not by a name in a prompt.
- *Training:* nothing found. The Workday API Terms are still not public.

### 12.7 SAP S/4HANA

**Status.** SAP does not offer one ready-made S/4HANA server. It offers the **MCP Gateway in SAP Integration Suite**, generally available since 2026-07-05, with which the customer turns chosen APIs into an MCP server ([docs](https://help.sap.com/docs/integration-suite/isuite-integrations-and-apis/model-context-protocol-mcp), [release notes](https://github.com/SAP-docs/btp-integration-suite/blob/main/docs/apim/API-Management/what-s-new-for-sap-api-management-cloud-foundry-d9d60be.md)) [doc].

**Requires.** An Integration Suite service plan that includes it; the list is in SAP Note 2903776, which needs a login. SAP community posts name the Premium and Enhanced editions [seen].

**Sign-in.** OAuth is mandatory. Either a technical user, or the signed-in person's identity passed through to S/4HANA. Choose the second [doc].

**Tools.** The customer picks the operations; names, inputs and answers follow from the OpenAPI description of the API, at most 50 tools per server. SAP's documentation uses the name `get_SalesOrder`. The integrator can hide parameters and fields [doc]. For us that means a server with two or three GET operations: supplier invoices, purchase orders, blocks. This sample assumes the customer named the tool that way [open]:

```json
{
  "jsonrpc": "2.0",
  "id": 51,
  "method": "tools/call",
  "params": {
    "name": "get_SupplierInvoice",
    "arguments": {
      "filter": "CompanyCode eq '1010' and PostingDate ge datetime'2026-10-01T00:00:00'",
      "top": 20
    }
  }
}
```

**Different from REST.** The answer should be the OData payload of section 9, minus hidden fields. The exact wrapping was not seen [open]. Limits are what the customer sets in the gateway, on top of those of S/4HANA. Clients must speak MCP version 2025-11-25 or 2026-07-28 [doc].

**Does this take us outside clause 2.2.2 (a)? For an agent's targeted reads, yes, within limits.** The clause forbids AI-planned calls "Except through and within the limits of SAP-endorsed architectures". SAP's FAQ v1.3 (June 2026, <https://d.dam.sap.com/x/UL9AiqH/SAP_API_Policy_FAQ_v1.3_June.pdf>) names the endorsed ones:

> "MCP Gateway on SAP Integration Suite: provides governed, controlled access for AI agents to the tools and services exposed through SAP's API landscape. [...] External AI platforms can connect to SAP via this pathway." (question 35)

> it "is also an endorsed path for managed MCP access to SAP endpoints subject to the compliance with the API Policy, in particular the scope of the Section 2.2.2." (question 37)

- *Clause (b) stays.* The gateway does not permit "large-scale data extraction or replication".
- *The other endorsed routes do not fit yet.* SAP's Agent Gateway for the A2A protocol "is not yet generally available" (<https://architecture.learning.sap.com/docs/ref-arch/d2e34e>). SAP-made MCP servers from Joule Studio are meant for agents built on SAP's platform.
- *An MCP server of our own* is allowed only if "all use complies with [...] the SAP API Policy" (question 56), so it does not make an agent's planning acceptable by itself.
- *Without the gateway: the agent writes the request and a fixed job runs it.* Question 40 puts "pre-defined, deterministic API call sequences without autonomous reasoning, AI planning, or LLM-based decision-making" outside 2.2.2. **Our pattern comes close to that sentence but does not clearly meet it**, because a model proposes the filter. It is stronger if a person approves every request and the job knows only a short list of request types. *Lawyer, or a written answer from SAP.* The FAQ itself is not part of any contract.
- *Training:* nothing found in the policy or the FAQ.

