# Zap template setup guide

How each template in [zap-templates.md](zap-templates.md) is set up on Zapier, with its ID, title, description, trigger and action settings. Titles match Zapier. Zapier reworded some descriptions in review, so the template on Zapier has the final wording. Create a new one in Zapier's Zap template editor for the ClassroomIO integration, then record its ID in `zap-templates.md` and `ZAPIER_TEMPLATE_IDS`.

## Rules for every template

- **Leave account-specific fields empty**: courses, cohorts, lessons, channels, lists, audiences, forms, folders and sheets. Each user picks their own when they turn the Zap on. Required fields left empty are asked for before the Zap can be turned on.
- **The editor can't connect accounts.** It shows each app's sample data, so a partner trigger's fields may appear only as placeholders. Map a field when its pill appears; otherwise leave it empty and say so in the description, as the Typeform template does.
- **Keys you type** in Data, Attributes, Metadata and Properties are lowercase snake_case, such as `course_title`; Customer.io reads it in Liquid as `{{event.course_title}}`. The value after `=` is the ClassroomIO field to map. Event names are lowercase snake_case too, such as `course_completed`, except where an app names its own events.
- **ClassroomIO field names** are Zapier's labels for the trigger's sample, for example Student Name, Student Email, Course Title, Admin Course URL, Lesson Title, Exercise Title, Status, Due Date, Certificate Display ID and Certificate Issued At.
- **Partner trigger, action and search names** match each app's page on zapier.com (checked 2026-12-14). Confluence is the **Confluence Cloud** app. **Partner field names** are the usual labels; use whatever the editor shows for the same field.
- **Create Lesson** templates need ClassroomIO Zapier app 1.1.0 to be public first.
- **Multi-step templates** number every step: Step 1 is the trigger, then add each action in the order shown. "Step 2's Output" means that field from Step 2.
- **Slack links** written as `<Admin Course URL|Open in ClassroomIO>` show the text as a link: type `<`, map Admin Course URL, then type `|Open in ClassroomIO>`.

All 87 templates are on Zapier. The first 12 were created before this guide, so their entries have only the ID.

## HubSpot

### 1. Enroll ClassroomIO students when HubSpot deals are updated to Closed Won

`hubspot_deal_stage_enroll` · template [255739420](https://zapier.com/webintent/create-zap?template=255739420)

### 2. Enroll new HubSpot list contacts in ClassroomIO courses

`hubspot_list_enroll` · template [255739411](https://zapier.com/webintent/create-zap?template=255739411)

### 3. Enroll students from new HubSpot form submissions in ClassroomIO courses

`hubspot_form_enroll` · template [255740927](https://zapier.com/webintent/create-zap?template=255740927)

**Description:** Enroll everyone who submits your HubSpot form in the ClassroomIO course of your choice. New people get an email invite.

**Trigger:** HubSpot › New Form Submission

- Form: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: Email.
- Send Email: Yes.

### 4. Create or update HubSpot contacts when students complete ClassroomIO courses

`hubspot_completed_contact` · template [255740928](https://zapier.com/webintent/create-zap?template=255740928)

**Description:** Create or update the HubSpot contact of every student who completes a ClassroomIO course. When you set up the Zap, map the student's name and course to your contact properties so you can follow up from HubSpot.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** HubSpot › Create or Update Contact

- Email: Student Email.
- First Name and the other contact properties load from the user's HubSpot account, so the editor can't show them; users map Student Name, and the course to a property of their own, when they set up the Zap.

### 5. Add HubSpot contacts to a list when they earn new ClassroomIO certificates

`hubspot_certificate_list` · template [255740929](https://zapier.com/webintent/create-zap?template=255740929)

**Description:** Add every student who earns a ClassroomIO certificate to the HubSpot list of your choice. Students who aren't in HubSpot yet are added as contacts first. Use the list to send certified students their next offer or newsletter.

**Step 1, trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Step 2, action:** HubSpot › Create or Update Contact

- Email: Student Email.
- Other contact properties: leave them for users; they load from the user's HubSpot account.

**Step 3, action:** HubSpot › Add Contact to List

- List Name: leave empty.
- Contact: choose Custom, then map Canonical Vid from Step 2 (the contact's ID).
- Halt my task if contact is already a member of the list: True.

**Note:** Only static lists can be picked, and HubSpot asks for Marketing Hub Starter or higher.

## Salesforce

### 6. Create Salesforce records for new ClassroomIO certificates

`salesforce_certificate_record` · template [255740964](https://zapier.com/webintent/create-zap?template=255740964)

**Description:** Record every ClassroomIO certificate in Salesforce, on the object of your choice. Map the student's email, course, certificate number and issue date to your own fields.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Salesforce › Create Record

- Salesforce Object: leave empty; each user picks the object that holds their certificates.
- Use Assignment Rules: No; assignment rules only apply to leads and cases.
- Allow Duplicates: No, so Salesforce's own duplicate rules still apply.
- The object's fields appear only after an object is picked, so the editor can't map them; users map Student Email, Course Title, Certificate Display ID and Certificate Issued At to their own fields when they set up the Zap.

**Note:** Certificate Issued At carries its UTC offset, so the moment is the same in either Create Record action. If a user's issue date ever looks a day off in a date-only field, Create Record (UTC) is the variant to try.

### 7. Update Salesforce contacts when students complete ClassroomIO courses

`salesforce_completed_contact` · template [255740967](https://zapier.com/webintent/create-zap?template=255740967)

**Description:** Update the Salesforce contact of every student who completes a ClassroomIO course. In the find step, search contacts by Email using Student Email.

**Step 1, trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Step 2, action:** Salesforce › Find Record

- Salesforce Object: Contact, entered as a custom value: click the ⋯ next to the field, choose Custom and type Contact (capital C; it's case-sensitive). The list itself can't load without a connected account.
- Field to Search By: Email, the same way if the field appears (Custom, then Email with a capital E). If it doesn't appear, users choose Email when they set up the Zap.
- Search Value: Student Email.
- Second Field to Search By and Second Search Value: leave empty.
- Search Operator: leave as OR; it only matters with a second field.
- Successful if no search results are found?: leave False, so the run stops as halted for students with no Salesforce contact.
- If multiple search results are found: leave Return first search result.
- Create Salesforce Record if it doesn't exist yet?: No; this template only updates contacts that already exist.

**Step 3, action:** Salesforce › Update Contact

- Contact: the ID from Step 2.
- Other fields: leave empty for users.

**Note:** A student without a Salesforce contact stops at Step 2 as halted, not as an error, and Step 3 doesn't run.

### 8. Create Salesforce leads from new ClassroomIO payment requests

`salesforce_payment_lead` · template [255740968](https://zapier.com/webintent/create-zap?template=255740968)

**Description:** Create a Salesforce lead for everyone who requests to pay for a ClassroomIO course. When you set up the Zap, map their name, email and the course they asked about to your lead fields.

**Trigger:** ClassroomIO › New Payment Request

- Course: leave empty.

**Action:** Salesforce › Create Lead

- Use Assignment Rules: Yes, so the org's active lead assignment rule picks the owner, as it does for other new leads.
- Last Name, Email, Company, Description and the other lead fields load from the user's Salesforce account, so the editor can't show them; users map Student Name, Student Email and Course Title (for example, Description: Payment request for Course Title) when they set up the Zap. Company is required in most orgs but can stay empty where person accounts are on, and Zapier marks it required where it is, so the template doesn't tell users to fill it.

**Note:** With no active lead assignment rule, Yes changes nothing: the lead stays with the connected Salesforce user, as with No. A user who sets Lead Owner in the step should switch Use Assignment Rules to No, or the rule may reassign the lead.

### 9. Enroll new Salesforce contacts in ClassroomIO courses

`salesforce_contact_enroll` · template [255739428](https://zapier.com/webintent/create-zap?template=255739428)

### 10. Enroll contacts from updated Salesforce opportunities in ClassroomIO courses when those opportunities are won

`salesforce_opportunity_enroll` · template [255740969](https://zapier.com/webintent/create-zap?template=255740969)

**Description:** Enroll the primary contact of every Salesforce opportunity you win in the ClassroomIO course of your choice. New people get an email invite. When you set up the Zap, set the trigger to fire when Stage is updated to your won stage, such as Closed Won, and map the contact's Email to Student Email.

**Step 1, trigger:** Salesforce › Updated Field on Record

- Salesforce Object: Opportunity, entered as a custom value: click the ⋯ next to the field, choose Custom and type Opportunity (capital O). The list can't load without a connected account.
- Field and Field updated to load from the user's Salesforce account once an object is picked, so the editor can't show them; users choose Stage and their won stage (Closed Won unless they renamed it) when they set up the Zap.

**Step 2, action:** Salesforce › Find Record by Query

- Salesforce Object: Contact, entered as a custom value: click the ⋯ next to the field, choose Custom and type Contact (capital C; it's case-sensitive).
- SOQL WHERE Clause: `Id IN (SELECT ContactId FROM OpportunityContactRole WHERE OpportunityId = '<ID from Step 1>' AND IsPrimary = true AND Opportunity.IsWon = true)`, with the opportunity's ID from Step 1 mapped in place of `<ID from Step 1>`, inside the single quotes.
- Sort by, Sort Order and Maximum Number of Records: leave LastModifiedDate, Descending and 2000; only one contact can match, so they don't change the result.
- Successful if no search results are found?: leave False, so the run stops as halted when the deal isn't won or has no primary contact.
- If multiple search results are found: leave Return first search result; an opportunity has only one primary contact.
- Create Salesforce Record if it doesn't exist yet?: No; the contact must already be on the deal.

**Step 3, action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: leave empty. The editor lists only ID from Step 2, because Zapier shows a search's other fields only after a test with a Salesforce account; users map the Email from Step 2 when they set up the Zap.
- Send Email: Yes.

**Note:** Opportunities have no email of their own, so Step 2 finds the deal's primary contact. The query also checks that the deal is won, in case the trigger fires on another Stage change; that run, and a won deal with no primary contact, stops at Step 2 as halted without using a task. Zapier supports this trigger only on objects with fewer than 104,000 records. The editor can't run the query without a Salesforce account, so test it once on a Salesforce org before publishing.

## Mailchimp

### 11. Add or update subscribers for new ClassroomIO course enrollments in Mailchimp

`mailchimp_enrollment_subscriber` · template [255739430](https://zapier.com/webintent/create-zap?template=255739430)

### 12. Tag Mailchimp subscribers who complete ClassroomIO courses

`mailchimp_completed_tag` · template [255740938](https://zapier.com/webintent/create-zap?template=255740938)

**Description:** Add the Mailchimp tag of your choice to every student who completes a ClassroomIO course. Students who aren't in your audience yet get Mailchimp's confirmation email and are tagged once they confirm. Use the tag to send graduates their next course or a follow-up campaign.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Mailchimp › Add/Update Subscriber

- Audience: leave empty.
- Subscriber Email: Student Email.
- New Email: leave empty; it's only for changing a subscriber's address.
- Status: Subscribed.
- Double Opt-In: True, so people who aren't in the audience get Mailchimp's confirmation email and are only subscribed once they confirm.
- Update Existing: Yes, so current subscribers just get the tag.
- Replace Groups, Groups and Language Code: leave empty.
- Tag(s): leave empty; each user picks their own tag.

**Note:** Tag(s) adds the tag to a subscriber's existing tags and never removes others. A student who once unsubscribed is protected by Mailchimp and may not be re-added, so that run can fail.

### 13. Remove Mailchimp subscribers from a tag when students are removed from ClassroomIO courses

`mailchimp_removed_untag` · template [255740940](https://zapier.com/webintent/create-zap?template=255740940)

**Description:** Remove the Mailchimp tag of your choice from students when they're removed from a ClassroomIO course. Students who aren't in your audience are skipped.

**Step 1, trigger:** ClassroomIO › Student Removed From Course

- Course: leave empty.

**Step 2, action:** Mailchimp › Find Subscriber

- Audience: leave empty; users pick the same audience as in Step 3.
- Subscriber Email: Student Email.
- Should this step be considered a "success" when nothing is found?: leave it at No, so the run stops here for students who aren't in the audience.

**Step 3, action:** Mailchimp › Remove Subscriber from Tag

- Audience: leave empty; users pick the same audience as in Step 2.
- Subscriber Email: the Email from Step 2, so this step only runs when Step 2 found the subscriber.
- Tag: leave empty.

**Note:** For a student who isn't in the audience, Step 2 finds nothing and Zapier stops the run as Halted, not as an error, and no task is used.

### 14. Add ClassroomIO students from new Mailchimp subscribers

`mailchimp_subscriber_student` · template [255740944](https://zapier.com/webintent/create-zap?template=255740944)

**Description:** Invite every new subscriber in your Mailchimp audience to your ClassroomIO organization as a student. Each invite takes a student seat.

**Trigger:** Mailchimp › New Subscriber

- Audience: leave empty.

**Action:** ClassroomIO › Add Student to Organization

- Student Email: Email Address.
- Send Email: Yes.

### 15. Enroll new Mailchimp subscribers in ClassroomIO courses when they're tagged

`mailchimp_tag_enroll` · template [255740946](https://zapier.com/webintent/create-zap?template=255740946)

**Description:** Enroll subscribers in the ClassroomIO course of your choice as soon as they get the Mailchimp tag you pick. New people get an email invite.

**Trigger:** Mailchimp › New Subscriber in Segment or Tag

- Audience: leave empty.
- Segment or Tag: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: Email Address.
- Send Email: Yes.

## Customer.io

### 16. Create events for new ClassroomIO course completions in Customer.io

`customerio_completed_event` · template [255740908](https://zapier.com/webintent/create-zap?template=255740908)

**Description:** Send a course_completed event to Customer.io for every student who completes a ClassroomIO course. Use it to start follow-up campaigns.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Customer.io › Create Event

- Person (ID or email): Student Email.
- Event Name: course_completed.
- Data: course_title = Course Title, completed_at = Completed At.

### 17. Create or update Customer.io people for new ClassroomIO enrollments

`customerio_enrollment_person` · template [255740909](https://zapier.com/webintent/create-zap?template=255740909)

**Description:** Create or update the Customer.io person for every student who joins a ClassroomIO course, however they joined. Their name and course are saved as attributes.

**Trigger:** ClassroomIO › New Course Enrollment

- Course: leave empty.
- How They Joined: leave empty.

**Action:** Customer.io › Create or Update a Person

- Person (ID or email): Student Email.
- Email: Student Email.
- Attributes: name = Student Name, course_title = Course Title.

### 18. Send new ClassroomIO certificates to Customer.io as events

`customerio_certificate_event` · template [255740910](https://zapier.com/webintent/create-zap?template=255740910)

**Description:** Send a certificate_issued event to Customer.io for every certificate a student earns in ClassroomIO. The event carries the course title and certificate number for your congratulation campaigns.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Customer.io › Create Event

- Person (ID or email): Student Email.
- Event Name: certificate_issued.
- Data: course_title = Course Title, certificate_id = Certificate Display ID.

### 19. Create events for updated ClassroomIO compliance statuses in Customer.io

`customerio_compliance_event` · template [255740911](https://zapier.com/webintent/create-zap?template=255740911)

**Description:** Send an event to Customer.io whenever a learner's ClassroomIO compliance status changes. Use it to start reminder campaigns for overdue training.

**Trigger:** ClassroomIO › Compliance Status Changed

- Course: leave empty.

**Action:** Customer.io › Create Event

- Person (ID or email): Student Email.
- Event Name: compliance_status_changed.
- Data: status = Status, previous_status = Previous Status, course_title = Course Title, due_date = Due Date.

### 20. Send completed ClassroomIO lessons to Customer.io as events

`customerio_lesson_event` · template [255740912](https://zapier.com/webintent/create-zap?template=255740912)

**Description:** Send a lesson_completed event to Customer.io every time a student completes a ClassroomIO lesson. The event carries the lesson, the course and how far the student has got.

**Trigger:** ClassroomIO › Lesson Completed

- Course: leave empty.

**Action:** Customer.io › Create Event

- Person (ID or email): Student Email.
- Event Name: lesson_completed.
- Data: lesson_title = Lesson Title, course_title = Course Title, progress_percent = Course Progress Percent.

## Slack

### 21. Send Slack channel messages for completed ClassroomIO courses

`slack_completed_channel` · template [255739418](https://zapier.com/webintent/create-zap?template=255739418)

### 22. Send Slack direct messages for new ClassroomIO exercise submissions

`slack_submission_dm` · template [255739427](https://zapier.com/webintent/create-zap?template=255739427)

### 23. Send Slack channel messages for new ClassroomIO payment requests

`slack_payment_channel` · template [255741015](https://zapier.com/webintent/create-zap?template=255741015)

**Description:** Get a Slack alert in the channel of your choice every time someone requests to pay for a ClassroomIO course. The message links straight to the course in ClassroomIO.

**Trigger:** ClassroomIO › New Payment Request

- Course: leave empty.

**Action:** Slack › Send Channel Message

- Channel: leave empty.
- Message Text: Student Name (Student Email) requested to pay for Course Title. `<Admin Course URL|Open in ClassroomIO>`

### 24. Send Slack channel messages when ClassroomIO compliance training is due soon or overdue

`slack_compliance_channel` · template [255741017](https://zapier.com/webintent/create-zap?template=255741017)

**Description:** Get a Slack alert in the channel of your choice when a learner's ClassroomIO compliance training is due soon or overdue. The message shows the new status, the due date and a link to the course.

**Trigger:** ClassroomIO › Compliance Status Changed

- Course: leave empty.
- Status: Expiring soon, In grace period and Non-compliant.

**Action:** Slack › Send Channel Message

- Channel: leave empty.
- Message Text: Student Name is now Status for Course Title (due Due Date). `<Admin Course URL|Open in ClassroomIO>`

**Note:** The Status filter needs Zapier app 1.1.0: build this template after 1.1.0 is public. Users can pick other statuses when they set up the Zap; with none picked it runs on every change, including each enrollment.

### 25. Send Slack channel messages for new ClassroomIO certificates

`slack_certificate_channel` · template [255741018](https://zapier.com/webintent/create-zap?template=255741018)

**Description:** Celebrate every certificate your students earn in ClassroomIO with a message in the Slack channel of your choice. The message names the student and the course.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Slack › Send Channel Message

- Channel: leave empty.
- Message Text: Student Name earned a certificate for Course Title! 🎉

### 26. Enroll new Slack workspace members in ClassroomIO courses

`slack_member_enroll` · template [255741019](https://zapier.com/webintent/create-zap?template=255741019)

**Description:** Enroll everyone who joins your Slack workspace in the ClassroomIO onboarding course of your choice. New people get an email invite.

**Trigger:** Slack › New User

- Leave the settings as they are.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the user's email.
- Send Email: Yes.

### 27. Send Slack direct messages when students complete ClassroomIO lessons

`slack_lesson_dm` · template [255741016](https://zapier.com/webintent/create-zap?template=255741016)

**Description:** Get a Slack direct message every time a student completes a lesson in ClassroomIO. It shows how far they've got and links to the course.

**Trigger:** ClassroomIO › Lesson Completed

- Course: leave empty.

**Action:** Slack › Send Direct Message

- To Username: leave empty.
- Message Text: Student Name completed Lesson Title in Course Title (Course Progress Percent% done). `<Admin Course URL|Open in ClassroomIO>`

## Microsoft Teams

### 28. Send Microsoft Teams channel messages for completed ClassroomIO courses

`teams_completed_channel` · template [255739436](https://zapier.com/webintent/create-zap?template=255739436)

### 29. Send Microsoft Teams chat messages for new ClassroomIO exercise submissions

`teams_submission_chat` · template [255740947](https://zapier.com/webintent/create-zap?template=255740947)

**Description:** Get a Microsoft Teams message in the chat of your choice every time a student submits an exercise in ClassroomIO. It links straight to the submission so you can start grading.

**Trigger:** ClassroomIO › New Exercise Submission

- Course: leave empty.

**Action:** Microsoft Teams › Send Chat Message

- Chat: leave empty.
- Message: Student Name submitted Exercise Title in Course Title. Grade it in ClassroomIO: Admin Course URL

### 30. Send Microsoft Teams channel messages when ClassroomIO compliance training is due soon or overdue

`teams_compliance_channel` · template [255740950](https://zapier.com/webintent/create-zap?template=255740950)

**Description:** Get a Microsoft Teams alert in the channel of your choice when a learner's ClassroomIO compliance training is due soon or overdue. The message shows the new status, the due date and a link to the course.

**Trigger:** ClassroomIO › Compliance Status Changed

- Course: leave empty.
- Status: Expiring soon, In grace period and Non-compliant.

**Action:** Microsoft Teams › Send Channel Message

- Team and Channel: leave empty.
- Message: Student Name is now Status for Course Title (due Due Date). Open in ClassroomIO: Admin Course URL
- Message Text Format: Plain Text, so names and titles show as written.
- Importance: leave empty.

**Note:** The Status filter needs Zapier app 1.1.0: build this template after 1.1.0 is public. Users can pick other statuses when they set up the Zap; with none picked it runs on every change, including each enrollment.

### 31. Send Microsoft Teams channel messages for scheduled ClassroomIO live sessions

`teams_session_channel` · template [255740951](https://zapier.com/webintent/create-zap?template=255740951)

**Description:** Announce every live session you schedule in ClassroomIO in the Microsoft Teams channel of your choice. The message shows when the session starts and ends, and the joining link.

**Step 1, trigger:** ClassroomIO › Live Session Scheduled

- Course: leave empty.

**Step 2, action:** Filter by Zapier

- Only continue if: the Starts At from Step 1, (Text) Exists.

**Step 3, action:** Microsoft Teams › Send Channel Message

- Team and Channel: leave empty.
- Message: Lesson Title in Course Title runs from Starts At to Ends At. Join: Call URL
- Message Text Format: Plain Text, so names and titles show as written.
- Importance: leave empty.

**Note:** Ends At needs Zapier app 1.1.0: build this template after 1.1.0 is public. A moved session, a new call link or a new length posts a fresh message with the new details. The filter stops a session whose time was removed from posting a message with no times.

### 32. Enroll new Microsoft Teams members in ClassroomIO courses

`teams_member_enroll` · template [255740952](https://zapier.com/webintent/create-zap?template=255740952)

**Description:** Enroll everyone who joins your Microsoft Teams team in the ClassroomIO onboarding course of your choice. New people get an email invite.

**Trigger:** Microsoft Teams › New Team Member

- Team: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: Mail (it's empty in Zapier's sample, which is normal).
- Send Email: Yes.

**Note:** Map Mail, not User Principal Name. Mail is the member's email address; User Principal Name is their sign-in name, which for guests isn't a real inbox. A member with no mailbox has an empty Mail, and that run fails.

## Google Meet

### 33. Create Google Meet meetings for scheduled ClassroomIO live sessions

`meet_session_meeting` · template [255740913](https://zapier.com/webintent/create-zap?template=255740913)

**Description:** Create a Google Meet meeting for every live session you schedule in ClassroomIO. The meeting starts and ends with the session and is named after the lesson and course. If you only change a session's length later, update the meeting yourself.

**Step 1, trigger:** ClassroomIO › Live Session Scheduled

- Course: leave empty.

**Step 2, action:** Filter by Zapier

- Only continue if: the Starts At from Step 1, (Text) Exists.
- And: the Starts At from Step 1, (Text) Does not exactly match, the Previous Starts At from Step 1.

**Step 3, action:** Google Meet › Schedule a Meeting

- Calendar: leave empty.
- Summary: Lesson Title – Course Title.
- Start Date & Time: Starts At.
- End Date & Time: Ends At.
- Description: leave empty.

**Note:** Ends At needs Zapier app 1.1.0: build this template after 1.1.0 is public. ClassroomIO sends this event again when a session is moved, gets a new call link or changes length. The filter lets only new and moved sessions through, so pasting the Meet link into the lesson doesn't create a second meeting, and a session whose time is removed doesn't fail the run. A moved session gets a new meeting, so delete the old one; a change of length alone leaves the meeting as it is.

### 34. Schedule Google Meet review calls when students complete ClassroomIO courses

`meet_completed_meeting` · template [255740915](https://zapier.com/webintent/create-zap?template=255740915)

**Description:** Schedule a Google Meet review call with every student who completes a ClassroomIO course. The call is booked for the next day and lasts 30 minutes, and you can change both.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Google Meet › Schedule a Meeting

- Calendar: leave empty.
- Summary: Course review: Course Title – Student Name.
- Start Date & Time: Completed At, then type a space and +1d.
- End Date & Time: Completed At, then type a space and +1d +30m.
- Description: A call to review Course Title with you, now that you've completed it. Bring any questions you have.
- Attendees: Student Email.

**Note:** Start Date & Time and End Date & Time are date fields, marked with a calendar icon, so Zapier's date modifiers add the time without a Formatter step. A modifier is a sign, a number and a unit (m for minutes, h for hours, d for days), written after the date with a space before it. Change +1d in both fields to book the call later, such as +3d, and +30m to make it longer, such as +1h. The call starts at the same time of day the student finished the course.

## Google Calendar

### 35. Invite Google Calendar attendees to ClassroomIO courses when meetings end

`gcal_event_ended_invite` · template [255740918](https://zapier.com/webintent/create-zap?template=255740918)

**Description:** Invite everyone on a Google Calendar event to the ClassroomIO course of your choice when the event ends. Students already in your organization are enrolled right away, and your admins and tutors are skipped.

**Trigger:** Google Calendar › Event Ended

- Calendar: leave empty.

**Action:** ClassroomIO › Send Course Invite

- Course: leave empty.
- Emails: Attendee Emails.

**Note:** Needs Zapier app 1.1.0: on 1.0.0 the step fails when an attendee, such as the organizer, is an admin or tutor.

### 36. Send ClassroomIO course invites to attendees of new Google Calendar events

`gcal_event_invite` · template [255740917](https://zapier.com/webintent/create-zap?template=255740917)

**Description:** Invite everyone on a new Google Calendar event to the ClassroomIO course of your choice, so they can prepare before you meet. Students already in your organization are enrolled right away. It runs for one-time events, not repeating ones.

**Trigger:** Google Calendar › New Event

- Calendar: leave empty.

**Action:** ClassroomIO › Send Course Invite

- Course: leave empty.
- Emails: Attendee Emails.

**Note:** Zapier's New Event trigger doesn't support repeating events, so the description says so.

### 37. Add new ClassroomIO students to a Google Calendar event

`gcal_enrollment_attendee` · template [255740914](https://zapier.com/webintent/create-zap?template=255740914)

**Description:** Add every new student in a ClassroomIO course as a guest on the Google Calendar event of your choice. Use it for a kickoff call or a weekly class every student should attend.

**Trigger:** ClassroomIO › New Course Enrollment

- Course: leave empty.
- How They Joined: leave empty.

**Action:** Google Calendar › Add Attendee(s) to Event

- Calendar: leave empty.
- Event: leave empty.
- Attendee(s): Student Email.

## Zoom

### 38. Create Zoom webinar registrants from new ClassroomIO course enrollments

`zoom_enrollment_registrant` · template [255739432](https://zapier.com/webintent/create-zap?template=255739432)

### 39. Create Zoom meetings for scheduled ClassroomIO live sessions

`zoom_session_meeting` · template [255741030](https://zapier.com/webintent/create-zap?template=255741030)

**Description:** Create a Zoom meeting for every live session you schedule in ClassroomIO, at the same time and for the same length. The meeting is named after the lesson and the course. If you only change a session's length later, update the meeting yourself.

**Step 1, trigger:** ClassroomIO › Live Session Scheduled

- Course: leave empty.

**Step 2, action:** Filter by Zapier

- Only continue if: the Starts At from Step 1, (Text) Exists.
- And: the Starts At from Step 1, (Text) Does not exactly match, the Previous Starts At from Step 1.

**Step 3, action:** Zoom › Create Meeting

- Meeting Type: Meeting.
- Topic: Lesson Title – Course Title.
- Description: leave empty.
- When: Starts At.
- Time Zone: leave empty.
- Password: leave empty.
- Duration (in minutes): Duration Minutes.
- Leave the other fields empty, so the host's Zoom settings apply.

**Note:** Duration Minutes needs Zapier app 1.1.0: build this template after 1.1.0 is public. ClassroomIO sends this event again when a session is moved, gets a new call link or changes length. The filter lets only new and moved sessions through, so pasting the Zoom link into the lesson doesn't create a second meeting, and a session whose time is removed doesn't fail the run. A moved session gets a new meeting, so delete the old one in Zoom; a change of length alone leaves the meeting as it is. Starts At is sent in UTC; when you test the Zap, check that the meeting starts at the session's time.

### 40. Enroll new Zoom webinar registrants in ClassroomIO courses

`zoom_registrant_enroll` · template [255741037](https://zapier.com/webintent/create-zap?template=255741037)

**Description:** Enroll everyone who registers for your Zoom webinar in the ClassroomIO prep course of your choice. New people get an email invite.

**Trigger:** Zoom › New Webinar Registrant

- Webinar: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the registrant's email.
- Send Email: Yes.

### 41. Mark ClassroomIO lessons complete for new Zoom meeting or webinar participants

`zoom_joiner_lesson` · template [255741038](https://zapier.com/webintent/create-zap?template=255741038)

**Description:** Mark the ClassroomIO live lesson of your choice complete for every student who joins your Zoom meeting or webinar. Students need to join with the email they use in ClassroomIO.

**Trigger:** Zoom › New Participant Joined Webinar or Meeting

- Meeting or webinar: leave empty.

**Action:** ClassroomIO › Mark Lesson Complete

- Course: leave empty.
- Lesson: leave empty.
- Student Email: the participant's email.

**Note:** A participant with no email makes the step fail, and the student must already be enrolled in the course.

### 42. Upload new Zoom cloud recordings to your ClassroomIO media library

`zoom_recording_upload` · template [255741039](https://zapier.com/webintent/create-zap?template=255741039)

**Description:** Upload every new Zoom cloud recording to your ClassroomIO media library. ClassroomIO processes it for streaming, so it's ready to add to any lesson.

**Trigger:** Zoom › New Cloud Recording

- Leave the settings as they are.

**Action:** ClassroomIO › Upload Video to Media Library

- Video URL: Video Files Download URL.
- Video: leave empty.
- Video Title: Topic.

**Note:** Needs Zapier app 1.1.0 and a paid Zoom plan, which cloud recording needs. ClassroomIO downloads the recording from its link, so the link must open without signing in: in Zoom's Settings › Recording, keep Allow cloud recording sharing on, and turn off Require users to authenticate before viewing cloud recordings and Require passcode to access shared cloud recordings. Anyone with a recording's link can then watch it. This applies to recordings made after you change the settings. ClassroomIO downloads the file on its own servers, so long recordings work up to the workspace's maximum video file size. If you record views separately, each video is added on its own, numbered after the topic, up to 4 per recording.

## Zendesk

### 43. Enroll requesters of Zendesk tickets with new tags in ClassroomIO courses

`zendesk_tag_enroll` · template [255741022](https://zapier.com/webintent/create-zap?template=255741022)

**Description:** Enroll a ticket's requester in the ClassroomIO course of your choice when an agent adds the tag you pick. New people get an email invite.

**Step 1, trigger:** Zendesk › New Tag Added to Ticket

- Tag: leave empty; each user picks the tag their agents add.

**Step 2, action:** Zendesk › Find a User

- Query: type `user:` and map Requester Id from Step 1 right after it, with no space, so it reads like `user:1234`.
- Successful if no search results are found?: leave False, so the run stops as halted if the user can't be found.
- If multiple search results are found: leave Return first search result; an ID matches one user.
- Create Zendesk User if it doesn't exist yet?: No; the requester already exists.

**Step 3, action:** Filter by Zapier

- Only continue if: the Email from Step 2, Exists.

**Step 4, action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the Email from Step 2.
- Send Email: Yes.

**Note:** The ticket gives only the requester's ID, so Step 2 finds the user. Zendesk documents `user:` followed by an ID as the way to search users by ID, and `id:` doesn't work there. Requesters with no email address, such as phone-only or messaging contacts, stop at the filter without using a task; without it, the empty Student Email would make the run fail.

### 44. Create Zendesk tickets for overdue ClassroomIO compliance training

`zendesk_compliance_ticket` · template [255741024](https://zapier.com/webintent/create-zap?template=255741024)

**Description:** Open a Zendesk ticket for a learner when their ClassroomIO compliance training is past its due date, in its grace period or non-compliant. Your team can then follow up on the overdue training.

**Trigger:** ClassroomIO › Compliance Status Changed

- Course: leave empty.
- Status: In grace period and Non-compliant.

**Action:** Zendesk › Create Ticket

- Subject: Compliance: Student Name – Course Title is Status
- First Comment/Description format: leave Plaintext/Markdown.
- First Comment/Description, one line each:
  - Student Name's compliance status for Course Title is now Status.
  - Due: Due Date
  - Open in ClassroomIO: Admin Course URL
- Should the first Comment be public?: No, so Zendesk doesn't email the student the admin link or a request-received notice.
- Requester Name: Student Name.
- Requester Email: Student Email.
- Every other field: leave empty.

**Note:** The Status filter needs Zapier app 1.1.0: build this template after 1.1.0 is public. Expiring soon is left out so tickets open only for overdue training; users who want a ticket before the due date can add it when they set up the Zap. A student who isn't in Zendesk yet is added as an end user, because the ticket needs them as its requester; if the help desk sends a welcome email to users created by agents or admins, they may get one.

### 45. Create Zendesk tickets for new ClassroomIO payment requests

`zendesk_payment_ticket` · template [255741026](https://zapier.com/webintent/create-zap?template=255741026)

**Description:** Open a Zendesk ticket for everyone who requests to pay for a ClassroomIO course. The ticket links to the course so your team can follow up.

**Trigger:** ClassroomIO › New Payment Request

- Course: leave empty.

**Action:** Zendesk › Create Ticket

- Subject: Payment request for Course Title.
- First Comment/Description format: leave Plaintext/Markdown.
- First Comment/Description, one line each:
  - Student Name (Student Email) asked to pay for Course Title (Course Cost Course Currency).
  - Open in ClassroomIO: Admin Course URL
- Should the first Comment be public?: No, so Zendesk doesn't email the student the admin link or a request-received notice.
- Requester Name: Student Name.
- Requester Email: Student Email.
- Every other field: leave empty.

**Note:** A student who isn't in Zendesk yet is added as an end user, because the ticket needs them as its requester; if the help desk sends a welcome email to users created by agents or admins, they may get one.

### 46. Update Zendesk users when students complete ClassroomIO courses

`zendesk_completed_user` · template [255741027](https://zapier.com/webintent/create-zap?template=255741027)

**Description:** Record each completed ClassroomIO course in the notes of the learner's Zendesk user, keeping the notes already there. Students who aren't in Zendesk are skipped.

**Step 1, trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Step 2, action:** Zendesk › Find a User

- Query: type `email:` and map Student Email right after it, with no space, so it reads like `email:jane@example.com`.
- Successful if no search results are found?: leave False, so the run stops as halted for students who aren't in Zendesk.
- If multiple search results are found: leave Return first search result.
- Create Zendesk User if it doesn't exist yet?: No; this template only updates people already in Zendesk.

**Step 3, action:** Zendesk › Update User

- User: the ID from Step 2.
- Notes, one line each:
  - the Notes from Step 2
  - Completed Course Title on Completed At.
- Every other field: leave empty.

**Note:** Zendesk replaces a user's notes when they're updated, so Step 3 maps the existing Notes from Step 2 first and adds the completion on a new line; each completion adds a line. Tags are left out on purpose: updating them would likely replace the user's existing tags, and user tags only work when a Zendesk admin has turned them on. Teams that want every learner recorded, even before their first ticket, can switch Create Zendesk User to Yes; if their Zendesk sends a welcome email to users created by agents or admins, each new learner gets that email.

### 47. Enroll new Zendesk users in ClassroomIO courses

`zendesk_user_enroll` · template [255741029](https://zapier.com/webintent/create-zap?template=255741029)

**Description:** Enroll every new Zendesk user in the ClassroomIO getting-started course of your choice. New people get an email invite.

**Step 1, trigger:** Zendesk › New User

- Leave the settings as they are.

**Step 2, action:** Filter by Zapier

- Only continue if: the Email from Step 1, Exists.

**Step 3, action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the Email from Step 1.
- Send Email: Yes.

**Note:** Zendesk creates users without an email address from phone calls, WhatsApp, social channels and messaging chats. They stop at the filter without using a task; without it, the empty Student Email would make the run fail.

## Intercom

### 48. Send Intercom messages when students complete ClassroomIO courses

`intercom_completed_message` · template [255740930](https://zapier.com/webintent/create-zap?template=255740930)

**Description:** Send an Intercom email to every student who completes a ClassroomIO course. Students who aren't in Intercom yet are added as users first. The email congratulates them on the course by name, and you can change the wording.

**Step 1, trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Step 2, action:** Intercom › Create/Update User

- Email: Student Email.
- Name: Student Name.
- This step makes sure the student exists in Intercom and gives Step 3 their contact ID.

**Step 3, action:** Intercom › Send Message to Contact

- From: leave empty; each user picks the teammate the email comes from.
- To: choose Custom, then map the ID from Step 2.
- Message Type: Email.
- Subject: Congratulations on completing Course Title
- Body: Hi Student Name, congratulations on completing Course Title!
- Template: Personal.
- Create Conversation Without Contact Reply?: False.

**Note:** Email reaches every student. In-app messages only show inside an app that runs your Intercom Messenger, which ClassroomIO's student site doesn't.

### 49. Tag Intercom contacts who complete ClassroomIO courses

`intercom_completed_tag` · template [255740931](https://zapier.com/webintent/create-zap?template=255740931)

**Description:** Add the Intercom tag of your choice to every student who completes a ClassroomIO course. Students who aren't in Intercom yet are added as users first. Use it to mark, for example, everyone who finished onboarding.

**Step 1, trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Step 2, action:** Intercom › Create/Update User

- Email: Student Email.
- Name: Student Name.
- This step makes sure the student exists in Intercom and gives Step 3 their contact ID.

**Step 3, action:** Intercom › Add Tag to Contact

- Contact identifier type: ID.
- The contact field that appears next: map ID from Step 2.
- Tag selection method: ID.
- Tag ID: leave empty; each user picks their own tag.

### 50. Send completed ClassroomIO lessons to Intercom as events

`intercom_lesson_event` · template [255740932](https://zapier.com/webintent/create-zap?template=255740932)

**Description:** Record a lesson_completed event on the Intercom contact every time a student completes a ClassroomIO lesson. The event carries the lesson and course titles. Students need to be in your Intercom already, so add them before turning this on.

**Trigger:** ClassroomIO › Lesson Completed

- Course: leave empty.

**Action:** Intercom › Create Data Event

- Event name: lesson_completed.
- Created at: leave empty; Intercom records the time the event arrives, right after the lesson is completed.
- Contact identifier type: Email address.
- The contact field that appears next: Student Email.
- Metadata: two value sets, lesson_title = Lesson Title and course_title = Course Title.

**Note:** Intercom only records events for people it already has, so a student who isn't in Intercom makes the run fail. Pair it with a template that adds students to Intercom, such as the course-completion email, or sync them another way.

### 51. Enroll new Intercom users in ClassroomIO courses

`intercom_user_enroll` · template [255740933](https://zapier.com/webintent/create-zap?template=255740933)

**Description:** Enroll every new Intercom user in the ClassroomIO onboarding course of your choice. New people get an email invite.

**Trigger:** Intercom › New User

- Leave the settings as they are.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the user's email.
- Send Email: Yes.

### 52. Enroll newly tagged Intercom users in ClassroomIO courses

`intercom_tag_enroll` · template [255740934](https://zapier.com/webintent/create-zap?template=255740934)

**Description:** Enroll Intercom users in the ClassroomIO course of your choice as soon as they get the tag you pick. New people get an email invite.

**Trigger:** Intercom › Tag Added to User

- Tag: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: Contact Email (not User Email, which the trigger leaves empty).
- Send Email: Yes.

## Calendly

### 53. Enroll ClassroomIO students from new or rescheduled Calendly bookings

`calendly_booking_enroll` · template [255739375](https://zapier.com/webintent/create-zap?template=255739375)

### 54. Enroll new Calendly no-shows in ClassroomIO self-paced courses

`calendly_noshow_enroll` · template [255740897](https://zapier.com/webintent/create-zap?template=255740897)

**Description:** Enroll anyone marked as a no-show in Calendly in a self-paced ClassroomIO course, or any other type of course you choose, so they can catch up at their own pace. New people get an email invite.

**Trigger:** Calendly › Invitee No Show Created

- Leave every setting empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: Invitee Email.
- Send Email: Yes.

### 55. Add new Calendly routing form leads as ClassroomIO students

`calendly_form_student` · template [255740898](https://zapier.com/webintent/create-zap?template=255740898)

**Description:** Invite everyone who submits your Calendly routing form to your ClassroomIO organization as a student. When you set up the Zap, choose the form's email answer in the Student Email field.

**Trigger:** Calendly › New Routing Form Submission

- Routing Form: leave empty.

**Action:** ClassroomIO › Add Student to Organization

- Student Email: leave empty.
- Send Email: Yes.

### 56. Remove students from ClassroomIO courses when Calendly bookings are canceled

`calendly_cancel_remove` · template [255740899](https://zapier.com/webintent/create-zap?template=255740899)

**Description:** Remove invitees from the ClassroomIO course of your choice when they cancel their Calendly booking. If they were only invited, their invite is cancelled instead.

**Trigger:** Calendly › Invitee Canceled

- Leave every setting empty.

**Action:** ClassroomIO › Remove Student From Course

- Course: leave empty.
- Student Email: Invitee Email.

**Note:** Cancelling a pending invite needs Zapier app 1.1.0; on 1.0.0 the step fails for someone who hasn't joined.

## Cal.com

### 57. Enroll new Cal.com attendees in ClassroomIO courses

`calcom_booking_enroll` · template [255740879](https://zapier.com/webintent/create-zap?template=255740879)

**Description:** Enroll everyone who books a meeting with you on Cal.com in the ClassroomIO course of your choice. New people get an email invite.

**Trigger:** Cal.com › Booking Created

- Leave the settings as they are.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the attendee's email.
- Send Email: Yes.

### 58. Remove students from ClassroomIO courses when Cal.com bookings are cancelled

`calcom_cancel_remove` · template [255740895](https://zapier.com/webintent/create-zap?template=255740895)

**Description:** Remove attendees from the ClassroomIO course of your choice when they cancel their Cal.com booking. If they were only invited, their invite is cancelled instead.

**Trigger:** Cal.com › Booking Cancelled

- Leave the settings as they are.

**Action:** ClassroomIO › Remove Student From Course

- Course: leave empty.
- Student Email: the attendee's email.

**Note:** Cancelling a pending invite needs Zapier app 1.1.0; on 1.0.0 the step fails for someone who hasn't joined.

### 59. Send ClassroomIO course invites when Cal.com meetings end

`calcom_meeting_invite` · template [255740896](https://zapier.com/webintent/create-zap?template=255740896)

**Description:** Invite your attendees to the ClassroomIO course of your choice as soon as a Cal.com meeting ends. Students already in your organization are enrolled right away.

**Trigger:** Cal.com › Meeting Ended

- Leave the settings as they are.

**Action:** ClassroomIO › Send Course Invite

- Course: leave empty.
- Emails: the attendee's email.

## Google Sheets

### 60. Add ClassroomIO course completions to Google Sheets rows

`sheets_completed_row` · template [255740922](https://zapier.com/webintent/create-zap?template=255740922)

**Description:** Add a row to the Google Sheet of your choice every time a student completes a ClassroomIO course. Give your sheet a header row first, such as Name, Email, Course and Completed.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Google Sheets › Create Spreadsheet Row

- Drive, Spreadsheet and Worksheet: leave empty.
- Use Timezone set up on the spreadsheet to format date values?: True.
- The sheet's columns appear only after a worksheet is picked, so the editor can't map them; users map Student Name, Student Email, Course Title and Completed At to their own headers when they set up the Zap.

### 61. Add new ClassroomIO certificates to Google Sheets rows

`sheets_certificate_row` · template [255740923](https://zapier.com/webintent/create-zap?template=255740923)

**Description:** Keep a certificate register in the Google Sheet of your choice, with a row for every certificate a student earns. Give your sheet a header row first, such as Name, Email, Course, Certificate and Issued.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Google Sheets › Create Spreadsheet Row

- Drive, Spreadsheet and Worksheet: leave empty.
- Use Timezone set up on the spreadsheet to format date values?: True.
- The sheet's columns appear only after a worksheet is picked, so the editor can't map them; users map Student Name, Student Email, Course Title, Certificate Display ID and Certificate Issued At to their own headers when they set up the Zap.

### 62. Add updated ClassroomIO learner compliance statuses to Google Sheets as rows

`sheets_compliance_row` · template [255740924](https://zapier.com/webintent/create-zap?template=255740924)

**Description:** Add a row to the Google Sheet of your choice whenever a learner's ClassroomIO compliance status changes. Give your sheet a header row first, such as Name, Email, Course, Status and Due.

**Trigger:** ClassroomIO › Compliance Status Changed

- Course: leave empty.

**Action:** Google Sheets › Create Spreadsheet Row

- Drive, Spreadsheet and Worksheet: leave empty.
- Use Timezone set up on the spreadsheet to format date values?: True.
- The sheet's columns appear only after a worksheet is picked, so the editor can't map them; users map Student Name, Student Email, Course Title, Status and Due Date to their own headers when they set up the Zap.

### 63. Add new ClassroomIO payment requests to Google Sheets rows

`sheets_payment_row` · template [255740925](https://zapier.com/webintent/create-zap?template=255740925)

**Description:** Track every ClassroomIO payment request in the Google Sheet of your choice. Give your sheet a header row first, such as Name, Email and Course.

**Trigger:** ClassroomIO › New Payment Request

- Course: leave empty.

**Action:** Google Sheets › Create Spreadsheet Row

- Drive, Spreadsheet and Worksheet: leave empty.
- Use Timezone set up on the spreadsheet to format date values?: True.
- The sheet's columns appear only after a worksheet is picked, so the editor can't map them; users map Student Name, Student Email and Course Title to their own headers when they set up the Zap.

### 64. Enroll ClassroomIO students from new Google Sheets rows

`sheets_row_enroll` · template [255739429](https://zapier.com/webintent/create-zap?template=255739429)

### 65. Add students to ClassroomIO cohorts from new Google Sheets rows

`sheets_row_cohort` · template [255740926](https://zapier.com/webintent/create-zap?template=255740926)

**Description:** Add everyone you list in a Google Sheet to the ClassroomIO cohort of your choice. New people get an email invite. Put a header in row 1, emails in column A and names in column B. If they're in other columns, pick them in the Student Email and Name fields.

**Trigger:** Google Sheets › New Spreadsheet Row

- Drive, Spreadsheet and Worksheet: leave empty.

**Action:** ClassroomIO › Add Student to Cohort

- Cohort: leave empty.
- Student Email: COL A.
- Name: COL B.

## Notion

### 66. Add ClassroomIO course completions as Notion data source items

`notion_completed_item` · template [255740954](https://zapier.com/webintent/create-zap?template=255740954)

**Description:** Add an item to the Notion database of your choice every time a student completes a ClassroomIO course. Map the student, course and completion date to your own properties.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Notion › Create Data Source Item

- Data Source: leave empty; each user picks their own database.
- Template Mode: leave empty, so no Notion page template is applied. Users whose database has a default template can choose it.
- Content and Content Format: leave empty; the database properties hold the data.
- The database's properties appear only after a data source is picked, so the editor can't map them; users map Student Name, Student Email, Course Title and Completed At to their own properties when they set up the Zap.

### 67. Create Notion pages for newly published ClassroomIO courses

`notion_course_page` · template [255740960](https://zapier.com/webintent/create-zap?template=255740960)

**Description:** Add a page under the Notion page of your choice for every course you publish in ClassroomIO. Each page shows who published it, its price and tags, and links to the landing page and to the course in ClassroomIO.

**Trigger:** ClassroomIO › Course Published

- Leave the settings as they are.

**Action:** Notion › Create Page

- Parent Page: leave empty.
- Title: Course Title.
- Content, one line each:
  - Published by Actor Name.
  - Price: Course Cost Course Currency
  - Tags: Course Tags
  - Landing page: Course Landing Page URL
  - Manage in ClassroomIO: Admin Course URL

**Note:** Field names follow Zapier's labels for the sample, such as Actor Name and Course Tags; use whatever the editor shows for the same field.

### 68. Enroll students in ClassroomIO courses from new Notion database items

`notion_item_enroll` · template [255740963](https://zapier.com/webintent/create-zap?template=255740963)

**Description:** Enroll everyone you add to a Notion database in the ClassroomIO course of your choice. New people get an email invite. When you set up the Zap, choose the database's email property in the Student Email field.

**Trigger:** Notion › New Data Source Item

- Data Source: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: leave empty.
- Send Email: Yes.

## Confluence

### 69. Create Confluence pages for new ClassroomIO certificates

`confluence_cert_log` · template [255740907](https://zapier.com/webintent/create-zap?template=255740907)

**Description:** Log every ClassroomIO certificate as a page in the Confluence space of your choice. Each page shows the student, course, certificate number and a link to verify it.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Confluence Cloud › Create Page or Blog Post

- Site: leave empty.
- Space: leave empty.
- Type: Page.
- Title: Student Name – Course Title.
- Body: Certificate Certificate Display ID, issued Certificate Issued At. Verify it at Certificate Verify URL.

**Note:** Site and Space load from the user's own Confluence account, so the editor can't fill them. Certificate Verify URL needs Zapier app 1.1.0: the 1.0.0 sample has no verify link, so build this template after 1.1.0 is public.

### 70. Turn new Confluence policy pages into ClassroomIO compliance lessons

`confluence_policy_lesson` · template [255740905](https://zapier.com/webintent/create-zap?template=255740905)

**Description:** Add a lesson to a compliance ClassroomIO course, or any other type of course you choose whenever a page is published in your Confluence policies space. When you set up the Zap, choose that space in the trigger.

**Trigger:** Confluence Cloud › New Page or Blog Post (in your policies space)

- Site: leave empty.
- Space: leave empty; the list loads from the user's Confluence account.
- Type: Page.

**Action:** ClassroomIO › Create Lesson

- Course: leave empty.
- Section: leave empty.
- Title: the page title.
- Content: the page body.
- Release to Students: Yes.

**Note:** Needs Zapier app 1.1.0.

## Typeform

### 71. Enroll ClassroomIO students from new Typeform entries

`typeform_entry_enroll` · template [255739434](https://zapier.com/webintent/create-zap?template=255739434)

### 72. Add students to ClassroomIO cohorts from new Typeform entries

`typeform_entry_cohort` · template [255741020](https://zapier.com/webintent/create-zap?template=255741020)

**Description:** Add everyone who submits your Typeform to the ClassroomIO cohort of your choice. New people get an email invite. When you set up the Zap, choose your form's email question in the Student Email field.

**Trigger:** Typeform › New Entry

- Form: leave empty.

**Action:** ClassroomIO › Add Student to Cohort

- Cohort: leave empty.
- Student Email: leave empty.
- Name: leave empty.

### 73. Add ClassroomIO students from new Typeform entries

`typeform_entry_student` · template [255741021](https://zapier.com/webintent/create-zap?template=255741021)

**Description:** Invite everyone who submits your Typeform to your ClassroomIO organization as a student. When you set up the Zap, choose your form's email question in the Student Email field.

**Trigger:** Typeform › New Entry

- Form: leave empty.

**Action:** ClassroomIO › Add Student to Organization

- Student Email: leave empty.
- Send Email: Yes.

## Jotform

### 74. Enroll students in ClassroomIO courses from new Jotform submissions

`jotform_submission_enroll` · template [255740935](https://zapier.com/webintent/create-zap?template=255740935)

**Description:** Enroll everyone who submits your Jotform in the ClassroomIO course of your choice. New people get an email invite. When you set up the Zap, choose your form's email question in the Student Email field.

**Trigger:** Jotform › New Submission

- Form: leave empty.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: leave empty.
- Send Email: Yes.

### 75. Send Jotform feedback forms when students complete ClassroomIO courses

`jotform_completed_form` · template [255740936](https://zapier.com/webintent/create-zap?template=255740936)

**Description:** Send the Jotform feedback form of your choice to every student who completes a ClassroomIO course. When you set up the Zap, map the student's name and course to your form so each response shows who it's from.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Jotform › Assign Prefilled Form

- Form: leave empty.
- Email: Student Email.
- Invitation message: Thanks for completing Course Title! Tell us what you thought.
- Prefilled Field Permissions: Read only, so students can't change their name or course.
- The form's questions appear only after a form is picked, so the editor can't prefill them; users map Student Name and Course Title to their own questions when they set up the Zap.

**Note:** Jotform may ask some students to create a Jotform account before they can open an assigned form.

### 76. Add ClassroomIO students from new Jotform submissions

`jotform_submission_student` · template [255740937](https://zapier.com/webintent/create-zap?template=255740937)

**Description:** Invite everyone who submits your Jotform to your ClassroomIO organization as a student. When you set up the Zap, choose your form's email question in the Student Email field.

**Trigger:** Jotform › New Submission

- Form: leave empty.

**Action:** ClassroomIO › Add Student to Organization

- Student Email: leave empty.
- Send Email: Yes.

## Mixpanel

### 77. Track ClassroomIO course completions in Mixpanel

`mixpanel_completed_event` · template [255740955](https://zapier.com/webintent/create-zap?template=255740955)

**Description:** Track a course_completed event in Mixpanel for every student who completes a ClassroomIO course. The event records which course they finished.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Mixpanel › Track Event

- Event: course_completed.
- Distinct ID: Student Email.
- Properties: course = Course Title.

**Note:** Use the same Distinct ID in every Mixpanel Zap so events and profiles join up. If your Mixpanel already identifies people by another ID, such as the ID from your sign-in provider, map that instead (Student External Id holds it when students sign in through it).

### 78. Track new ClassroomIO enrollments in Mixpanel

`mixpanel_enrollment_event` · template [255740956](https://zapier.com/webintent/create-zap?template=255740956)

**Description:** Track a course_enrolled event in Mixpanel for every student who joins a ClassroomIO course. The event records the course and how they joined.

**Trigger:** ClassroomIO › New Course Enrollment

- Course: leave empty.
- How They Joined: leave empty.

**Action:** Mixpanel › Track Event

- Event: course_enrolled.
- Distinct ID: Student Email.
- Properties: course = Course Title, source = Source Method.

**Note:** Use the same Distinct ID in every Mixpanel Zap so events and profiles join up. If your Mixpanel already identifies people by another ID, such as the ID from your sign-in provider, map that instead (Student External Id holds it when students sign in through it).

### 79. Track completed ClassroomIO lessons in Mixpanel

`mixpanel_lesson_event` · template [255740957](https://zapier.com/webintent/create-zap?template=255740957)

**Description:** Track a lesson_completed event in Mixpanel every time a student completes a ClassroomIO lesson. The event records the lesson and the course.

**Trigger:** ClassroomIO › Lesson Completed

- Course: leave empty.

**Action:** Mixpanel › Track Event

- Event: lesson_completed.
- Distinct ID: Student Email.
- Properties: lesson = Lesson Title, course = Course Title.

**Note:** Use the same Distinct ID in every Mixpanel Zap so events and profiles join up. If your Mixpanel already identifies people by another ID, such as the ID from your sign-in provider, map that instead (Student External Id holds it when students sign in through it).

### 80. Update student profiles for new ClassroomIO certificates in Mixpanel

`mixpanel_certificate_profile` · template [255740958](https://zapier.com/webintent/create-zap?template=255740958)

**Description:** Record on each student's Mixpanel profile the latest course they earned a ClassroomIO certificate for, and when. Use it to find students who have earned a certificate.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Mixpanel › Create or Update Profile

- Distinct ID: Student Email.
- Properties: last_certified_course = Course Title, last_certified_at = Certificate Issued At.

**Note:** Each new certificate replaces both values, so the profile shows only the latest one; it isn't cleared if a certificate later expires. Use the same Distinct ID in every Mixpanel Zap so events and profiles join up. If your Mixpanel already identifies people by another ID, such as the ID from your sign-in provider, map that instead (Student External Id holds it when students sign in through it).

## Circle

### 81. Enroll new Circle members in ClassroomIO courses

`circle_member_enroll` · template [255740900](https://zapier.com/webintent/create-zap?template=255740900)

**Description:** Enroll every new member of your Circle community in the ClassroomIO welcome course of your choice. New people get an email invite.

**Trigger:** Circle › New Member Added

- Leave the settings as they are.

**Action:** ClassroomIO › Enroll Student in Course

- Course: leave empty.
- Student Email: the member's email.
- Send Email: Yes.

### 82. Add Circle members to a space when they earn new ClassroomIO certificates

`circle_certificate_space` · template [255740901](https://zapier.com/webintent/create-zap?template=255740901)

**Description:** Give students access to the Circle space of your choice as soon as they earn a ClassroomIO certificate. Use it for an alumni or certified-members space.

**Trigger:** ClassroomIO › New Certificate

- Course: leave empty.

**Action:** Circle › Add Member to Space

- Space: leave empty.
- Email: Student Email.

### 83. Tag Circle members who complete ClassroomIO courses

`circle_completed_tag` · template [255740902](https://zapier.com/webintent/create-zap?template=255740902)

**Description:** Add the Circle tag of your choice to every student who completes a ClassroomIO course. Use the tag to find and welcome graduates in your community.

**Trigger:** ClassroomIO › Course Completed

- Course: leave empty.

**Action:** Circle › Tag Member

- Tag: leave empty.
- Email: Student Email.

### 84. Add new ClassroomIO cohort members to a Circle space group

`circle_cohort_group` · template [255740903](https://zapier.com/webintent/create-zap?template=255740903)

**Description:** Give everyone you add to a ClassroomIO cohort access to the Circle space group of your choice. Set up one Zap per cohort to give each cohort its own group.

**Trigger:** ClassroomIO › New Cohort Member

- Cohort: leave empty.

**Action:** Circle › Add Member to Space Group

- Space Group: leave empty.
- Email: Student Email.

### 85. Remove ClassroomIO students when Circle members are removed

`circle_removed_student` · template [255740904](https://zapier.com/webintent/create-zap?template=255740904)

**Description:** Remove members from your ClassroomIO organization, and every course in it, when they're removed from your Circle community. This keeps course access in step with community membership.

**Trigger:** Circle › Member Removed

- Leave the settings as they are.

**Action:** ClassroomIO › Remove Student From Organization

- Student Email: the member's email.

**Note:** Removes the student from every course. It can't be undone from Zapier.

## Google Drive

### 86. Upload new ClassroomIO certificates to Google Drive

`drive_certificate_upload` · template [255739422](https://zapier.com/webintent/create-zap?template=255739422)

### 87. Upload Google Meet recordings from Google Drive to your ClassroomIO media library

`drive_meet_recording_upload` · template [255741025](https://zapier.com/webintent/create-zap?template=255741025)

**Description:** Upload every Google Meet recording saved to Google Drive to your ClassroomIO media library, ready to add to any lesson. When you set up the Zap, choose the Google Meet folder in your My Drive. The Zap sets each recording to anyone with the link can view so its content can be downloaded, which means anyone holding a recording's link can open that file; do not turn this Zap on for recordings that must stay private.

**Step 1, trigger:** Google Drive › New File in Folder (the Google Meet folder)

- Drive: leave empty.
- Folder: leave empty; each user picks the Google Meet folder in their My Drive.
- Include Subfolders?: True, because Meet saves each meeting's files in its own subfolder.
- Subfolder Depth Limit: leave empty.
- Include Deleted Files?: leave Only return non-deleted files.

**Step 2, action:** Filter by Zapier

- Only continue if: the Mime Type from Step 1, (Text) Starts with, `video/`.

**Step 3, action:** Google Drive › Add File Sharing Preference

- Drive: leave empty.
- File: the ID from Step 1.
- Sharing preference: Anyone on the internet who has the link can view.

**Step 4, action:** ClassroomIO › Upload Video to Media Library

- Video URL: the Web Content Link from Step 1.
- Video: leave empty.
- Video Title: the Original Filename from Step 1.

**Note:** Since July 2026, Meet saves recordings, transcripts, meeting notes and chat logs together in a subfolder per meeting inside Google Meet; the old Meet Recordings folder became Legacy Meet Recordings inside it. Recordings are the only videos Meet saves there, so the filter lets only recordings through and transcripts, notes and chat logs don't fail the upload. Use New File in Folder, not the Realtime variant: a recording doesn't need to arrive within seconds, and this trigger's behaviour is documented. ClassroomIO downloads the recording itself, so long recordings work up to the workspace's maximum video file size, but only when the file opens without signing in: the sharing step makes every recording viewable by anyone with its link, and a Google Workspace admin can block link sharing outside the organization, which makes the upload fail. For large files ClassroomIO skips Google's virus-scan page the way Google's own download button does; Google doesn't document this, so it could stop working. Needs Zapier app 1.1.0.

## Not possible on Zapier

Skip these: the partner app has no trigger for them. See the last table in [zap-templates.md](zap-templates.md).
