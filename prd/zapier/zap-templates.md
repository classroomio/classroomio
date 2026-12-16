# Zap template work list

This is the list of Zap templates for ClassroomIO's Zapier listing, published and still to create. The Google Drive row is the certificate recipe on the website's automation page.

Twelve templates are published. The last column links each one, and `ZAPIER_TEMPLATE_IDS` in `packages/utils/src/constants/zapier.ts` holds the same IDs for the dashboard's Workflow Element and the website; a test fails when the two disagree. To add one, create it on Zapier, then record its ID in both places. A published template can't be edited from the Developer Platform: changes go through Zapier's contact form with the template ID. [zap-template-setup.md](zap-template-setup.md) has the title, description and settings for creating each one.

| App | Recipe id | Title | When (trigger) | Do (action) | Pairing page | Zapier template |
|---|---|---|---|---|---|---|
| HubSpot | `hubspot_deal_stage_enroll` | Enroll new customers in onboarding when a deal reaches a stage | HubSpot: Updated Deal Stage | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/hubspot |[255739420](https://zapier.com/webintent/create-zap?template=255739420) |
| HubSpot | `hubspot_list_enroll` | Enroll contacts when they join a HubSpot list | HubSpot: New Contact in List | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/hubspot |[255739411](https://zapier.com/webintent/create-zap?template=255739411) |
| HubSpot | `hubspot_form_enroll` | Enroll form sign-ups in a course | HubSpot: New Form Submission | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/hubspot | |
| HubSpot | `hubspot_completed_contact` | Update the contact when they complete a course | Course Completed | HubSpot: Create or Update Contact | https://zapier.com/apps/classroomio/integrations/hubspot | |
| HubSpot | `hubspot_certificate_list` | Add certified learners to a HubSpot list | New Certificate | HubSpot: Add Contact to List | https://zapier.com/apps/classroomio/integrations/hubspot | |
| Salesforce | `salesforce_certificate_record` | Record each certificate in Salesforce | New Certificate | Salesforce: Create Record | https://zapier.com/apps/classroomio/integrations/salesforce | |
| Salesforce | `salesforce_completed_contact` | Update the contact when they complete a course | Course Completed | Salesforce: Update Contact | https://zapier.com/apps/classroomio/integrations/salesforce | |
| Salesforce | `salesforce_payment_lead` | Create a lead for each payment request | New Payment Request | Salesforce: Create Lead | https://zapier.com/apps/classroomio/integrations/salesforce | |
| Salesforce | `salesforce_contact_enroll` | Enroll new contacts in onboarding | Salesforce: New Contact | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/salesforce |[255739428](https://zapier.com/webintent/create-zap?template=255739428) |
| Salesforce | `salesforce_opportunity_enroll` | Enroll customers when an opportunity is won | Salesforce: Updated Field on Record | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/salesforce | |
| Mailchimp | `mailchimp_enrollment_subscriber` | Add new enrollments to an audience | New Course Enrollment | Mailchimp: Add/Update Subscriber | https://zapier.com/apps/classroomio/integrations/mailchimp |[255739430](https://zapier.com/webintent/create-zap?template=255739430) |
| Mailchimp | `mailchimp_completed_tag` | Tag subscribers who complete a course | Course Completed | Mailchimp: Add/Update Subscriber | https://zapier.com/apps/classroomio/integrations/mailchimp | |
| Mailchimp | `mailchimp_removed_untag` | Remove the course tag when a student leaves | Student Removed From Course | Mailchimp: Remove Subscriber from Tag | https://zapier.com/apps/classroomio/integrations/mailchimp | |
| Mailchimp | `mailchimp_subscriber_student` | Add new subscribers as students | Mailchimp: New Subscriber | Add Student to Organization | https://zapier.com/apps/classroomio/integrations/mailchimp | |
| Mailchimp | `mailchimp_tag_enroll` | Enroll subscribers when they get a tag | Mailchimp: New Subscriber in Segment or Tag | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/mailchimp | |
| Customer.io | `customerio_completed_event` | Send course completions as events | Course Completed | Customer.io: Create Event | https://zapier.com/apps/classroomio/integrations/customerio | |
| Customer.io | `customerio_enrollment_person` | Create or update the person when they enroll | New Course Enrollment | Customer.io: Create or Update a Person | https://zapier.com/apps/classroomio/integrations/customerio | |
| Customer.io | `customerio_certificate_event` | Send certificates as events | New Certificate | Customer.io: Create Event | https://zapier.com/apps/classroomio/integrations/customerio | |
| Customer.io | `customerio_compliance_event` | Start reminder campaigns when training is overdue | Compliance Status Changed | Customer.io: Create Event | https://zapier.com/apps/classroomio/integrations/customerio | |
| Customer.io | `customerio_lesson_event` | Send lesson progress as events | Lesson Completed | Customer.io: Create Event | https://zapier.com/apps/classroomio/integrations/customerio | |
| Slack | `slack_completed_channel` | Post to a channel when a course is completed | Course Completed | Slack: Send Channel Message | https://zapier.com/apps/classroomio/integrations/slack |[255739418](https://zapier.com/webintent/create-zap?template=255739418) |
| Slack | `slack_submission_dm` | Message the tutor when a student submits an exercise | New Exercise Submission | Slack: Send Direct Message | https://zapier.com/apps/classroomio/integrations/slack |[255739427](https://zapier.com/webintent/create-zap?template=255739427) |
| Slack | `slack_payment_channel` | Alert the team about payment requests | New Payment Request | Slack: Send Channel Message | https://zapier.com/apps/classroomio/integrations/slack | |
| Slack | `slack_compliance_channel` | Flag overdue training in a channel | Compliance Status Changed | Slack: Send Channel Message | https://zapier.com/apps/classroomio/integrations/slack | |
| Slack | `slack_certificate_channel` | Celebrate new certificates | New Certificate | Slack: Send Channel Message | https://zapier.com/apps/classroomio/integrations/slack | |
| Slack | `slack_member_enroll` | Enroll new workspace members in onboarding | Slack: New User | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/slack | |
| Slack | `slack_lesson_dm` | Message the tutor when a student completes a lesson | Lesson Completed | Slack: Send Direct Message | https://zapier.com/apps/classroomio/integrations/slack | |
| Microsoft Teams | `teams_completed_channel` | Post to a channel when a course is completed | Course Completed | Microsoft Teams: Send Channel Message | https://zapier.com/apps/classroomio/integrations/microsoft-teams |[255739436](https://zapier.com/webintent/create-zap?template=255739436) |
| Microsoft Teams | `teams_submission_chat` | Message the tutor when a student submits an exercise | New Exercise Submission | Microsoft Teams: Send Chat Message | https://zapier.com/apps/classroomio/integrations/microsoft-teams | |
| Microsoft Teams | `teams_compliance_channel` | Flag overdue training in a channel | Compliance Status Changed | Microsoft Teams: Send Channel Message | https://zapier.com/apps/classroomio/integrations/microsoft-teams | |
| Microsoft Teams | `teams_session_channel` | Announce live sessions in a channel | Live Session Scheduled | Microsoft Teams: Send Channel Message | https://zapier.com/apps/classroomio/integrations/microsoft-teams | |
| Microsoft Teams | `teams_member_enroll` | Enroll new team members in onboarding | Microsoft Teams: New Team Member | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/microsoft-teams | |
| Google Meet | `meet_session_meeting` | Create a Meet for each live session | Live Session Scheduled | Google Meet: Schedule a Meeting | https://zapier.com/apps/classroomio/integrations/google-meet | |
| Google Meet | `meet_completed_meeting` | Book a review call when a course is completed | Course Completed | Google Meet: Schedule a Meeting | https://zapier.com/apps/classroomio/integrations/google-meet | |
| Google Calendar | `gcal_event_ended_invite` | Invite attendees to a course when a meeting ends | Google Calendar: Event Ended | Send Course Invite | https://zapier.com/apps/classroomio/integrations/google-calendar | |
| Google Calendar | `gcal_event_invite` | Invite meeting attendees to prep material | Google Calendar: New Event | Send Course Invite | https://zapier.com/apps/classroomio/integrations/google-calendar | |
| Google Calendar | `gcal_enrollment_attendee` | Add new students to a calendar event | New Course Enrollment | Google Calendar: Add Attendee(s) to Event | https://zapier.com/apps/classroomio/integrations/google-calendar | |
| Zoom | `zoom_enrollment_registrant` | Register new students for a webinar | New Course Enrollment | Zoom: Create Webinar Registrant | https://zapier.com/apps/classroomio/integrations/zoom |[255739432](https://zapier.com/webintent/create-zap?template=255739432) |
| Zoom | `zoom_session_meeting` | Create a Zoom meeting for each live session | Live Session Scheduled | Zoom: Create Meeting | https://zapier.com/apps/classroomio/integrations/zoom | |
| Zoom | `zoom_registrant_enroll` | Enroll webinar registrants in prep material | Zoom: New Webinar Registrant | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/zoom | |
| Zoom | `zoom_joiner_lesson` | Mark the live lesson complete when a learner joins | Zoom: New Participant Joined Webinar or Meeting | Mark Lesson Complete | https://zapier.com/apps/classroomio/integrations/zoom | |
| Zoom | `zoom_recording_upload` | Upload new recordings to the media library | Zoom: New Cloud Recording | Upload Video to Media Library | https://zapier.com/apps/classroomio/integrations/zoom | |
| Zendesk | `zendesk_tag_enroll` | Enroll a customer when an agent tags their ticket | Zendesk: New Tag Added to Ticket | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/zendesk | |
| Zendesk | `zendesk_compliance_ticket` | Open a ticket when training becomes overdue | Compliance Status Changed | Zendesk: Create Ticket | https://zapier.com/apps/classroomio/integrations/zendesk | |
| Zendesk | `zendesk_payment_ticket` | Open a ticket for each payment request | New Payment Request | Zendesk: Create Ticket | https://zapier.com/apps/classroomio/integrations/zendesk | |
| Zendesk | `zendesk_completed_user` | Record completed training on the Zendesk user | Course Completed | Zendesk: Update User | https://zapier.com/apps/classroomio/integrations/zendesk | |
| Zendesk | `zendesk_user_enroll` | Enroll new Zendesk users in a getting-started course | Zendesk: New User | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/zendesk | |
| Intercom | `intercom_completed_message` | Message users when they complete a course | Course Completed | Intercom: Send Message to Contact | https://zapier.com/apps/classroomio/integrations/intercom | |
| Intercom | `intercom_completed_tag` | Tag users who finish onboarding | Course Completed | Intercom: Add Tag to Contact | https://zapier.com/apps/classroomio/integrations/intercom | |
| Intercom | `intercom_lesson_event` | Send lesson progress as events | Lesson Completed | Intercom: Create Data Event | https://zapier.com/apps/classroomio/integrations/intercom | |
| Intercom | `intercom_user_enroll` | Enroll new users in onboarding | Intercom: New User | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/intercom | |
| Intercom | `intercom_tag_enroll` | Enroll users when they're tagged | Intercom: Tag Added to User | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/intercom | |
| Calendly | `calendly_booking_enroll` | Enroll invitees in prep material when they book | Calendly: Invitee Created or Rescheduled | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/calendly |[255739375](https://zapier.com/webintent/create-zap?template=255739375) |
| Calendly | `calendly_noshow_enroll` | Enroll no-shows in a self-paced course | Calendly: Invitee No Show Created | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/calendly | |
| Calendly | `calendly_form_student` | Add routing form leads as students | Calendly: New Routing Form Submission | Add Student to Organization | https://zapier.com/apps/classroomio/integrations/calendly | |
| Calendly | `calendly_cancel_remove` | Remove the prep course when a booking is canceled | Calendly: Invitee Canceled | Remove Student From Course | https://zapier.com/apps/classroomio/integrations/calendly | |
| Cal.com | `calcom_booking_enroll` | Enroll attendees in prep material when they book | Cal.com: Booking Created | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/calcom | |
| Cal.com | `calcom_cancel_remove` | Remove the prep course when a booking is cancelled | Cal.com: Booking Cancelled | Remove Student From Course | https://zapier.com/apps/classroomio/integrations/calcom | |
| Cal.com | `calcom_meeting_invite` | Send the follow-up course after the call | Cal.com: Meeting Ended | Send Course Invite | https://zapier.com/apps/classroomio/integrations/calcom | |
| Google Sheets | `sheets_completed_row` | Log completions in a sheet | Course Completed | Google Sheets: Create Spreadsheet Row | https://zapier.com/apps/classroomio/integrations/google-sheets | |
| Google Sheets | `sheets_certificate_row` | Keep a certificate register | New Certificate | Google Sheets: Create Spreadsheet Row | https://zapier.com/apps/classroomio/integrations/google-sheets | |
| Google Sheets | `sheets_compliance_row` | Log compliance changes | Compliance Status Changed | Google Sheets: Create Spreadsheet Row | https://zapier.com/apps/classroomio/integrations/google-sheets | |
| Google Sheets | `sheets_payment_row` | Track payment requests | New Payment Request | Google Sheets: Create Spreadsheet Row | https://zapier.com/apps/classroomio/integrations/google-sheets | |
| Google Sheets | `sheets_row_enroll` | Enroll everyone added to a sheet | Google Sheets: New Spreadsheet Row | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/google-sheets |[255739429](https://zapier.com/webintent/create-zap?template=255739429) |
| Google Sheets | `sheets_row_cohort` | Add everyone in a sheet to a cohort | Google Sheets: New Spreadsheet Row | Add Student to Cohort | https://zapier.com/apps/classroomio/integrations/google-sheets | |
| Notion | `notion_completed_item` | Track completions in a database | Course Completed | Notion: Create Data Source Item | https://zapier.com/apps/classroomio/integrations/notion | |
| Notion | `notion_course_page` | Add a page for each new course | Course Published | Notion: Create Page | https://zapier.com/apps/classroomio/integrations/notion | |
| Notion | `notion_item_enroll` | Enroll people added to a database | Notion: New Data Source Item | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/notion | |
| Confluence | `confluence_cert_log` | Log certifications to a team training page | New Certificate | Confluence: Create Page or Blog Post | https://zapier.com/apps/classroomio/integrations/confluence | |
| Confluence | `confluence_policy_lesson` | Turn new SOP or policy pages into compliance training | Confluence: New Page or Blog Post (in your policies space) | Create Lesson | https://zapier.com/apps/classroomio/integrations/confluence | |
| Typeform | `typeform_entry_enroll` | Enroll respondents in a course | Typeform: New Entry | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/typeform |[255739434](https://zapier.com/webintent/create-zap?template=255739434) |
| Typeform | `typeform_entry_cohort` | Add applicants to a cohort | Typeform: New Entry | Add Student to Cohort | https://zapier.com/apps/classroomio/integrations/typeform | |
| Typeform | `typeform_entry_student` | Add respondents as students | Typeform: New Entry | Add Student to Organization | https://zapier.com/apps/classroomio/integrations/typeform | |
| Jotform | `jotform_submission_enroll` | Enroll people who submit a form | Jotform: New Submission | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/jotform | |
| Jotform | `jotform_completed_form` | Send a feedback form when a course is completed | Course Completed | Jotform: Assign Prefilled Form | https://zapier.com/apps/classroomio/integrations/jotform | |
| Jotform | `jotform_submission_student` | Add people who submit a form as students | Jotform: New Submission | Add Student to Organization | https://zapier.com/apps/classroomio/integrations/jotform | |
| Mixpanel | `mixpanel_completed_event` | Track course completions | Course Completed | Mixpanel: Track Event | https://zapier.com/apps/classroomio/integrations/mixpanel | |
| Mixpanel | `mixpanel_enrollment_event` | Track enrollments | New Course Enrollment | Mixpanel: Track Event | https://zapier.com/apps/classroomio/integrations/mixpanel | |
| Mixpanel | `mixpanel_lesson_event` | Track lesson progress | Lesson Completed | Mixpanel: Track Event | https://zapier.com/apps/classroomio/integrations/mixpanel | |
| Mixpanel | `mixpanel_certificate_profile` | Mark certified users on their profile | New Certificate | Mixpanel: Create or Update Profile | https://zapier.com/apps/classroomio/integrations/mixpanel | |
| Circle | `circle_member_enroll` | Enroll new community members in a welcome course | Circle: New Member Added | Enroll Student in Course | https://zapier.com/apps/classroomio/integrations/circle | |
| Circle | `circle_certificate_space` | Unlock a space when a learner earns a certificate | New Certificate | Circle: Add Member to Space | https://zapier.com/apps/classroomio/integrations/circle | |
| Circle | `circle_completed_tag` | Tag members who complete a course | Course Completed | Circle: Tag Member | https://zapier.com/apps/classroomio/integrations/circle | |
| Circle | `circle_cohort_group` | Give cohort members access to a space group | New Cohort Member | Circle: Add Member to Space Group | https://zapier.com/apps/classroomio/integrations/circle | |
| Circle | `circle_removed_student` | Remove students who leave the community | Circle: Member Removed | Remove Student From Organization | https://zapier.com/apps/classroomio/integrations/circle | |
| Google Drive | `drive_certificate_upload` | Upload new certificates to Google Drive | New Certificate | Google Drive: Upload File | https://zapier.com/apps/classroomio/integrations/google-drive | [255739422](https://zapier.com/webintent/create-zap?template=255739422) |
| Google Drive | `drive_meet_recording_upload` | Upload Google Meet recordings to the media library | Google Drive: New File in Folder (the Google Meet folder) | Upload Video to Media Library | https://zapier.com/apps/classroomio/integrations/google-drive | |

## Not possible on Zapier today

The partner app has no trigger for these on Zapier, so they can't be built as templates.

| Idea | Why not | Closest template that works |
|---|---|---|
| Calendly: after a scheduled call, enroll invitees in a course | Calendly has no trigger for a meeting that has ended. | `gcal_event_ended_invite`, or Calendly: Meeting Recap Created if the team uses Calendly's notetaker |
| Google Meet: enroll participants when a meeting ends | Google Meet has no triggers on Zapier. | `gcal_event_ended_invite` |
| Google Meet: mark the live lesson complete when a learner joins | Google Meet has no triggers on Zapier, so nothing fires when someone joins. Meet's attendance report comes only on some paid Workspace plans, after the meeting, as a new spreadsheet, so a Zap would need a Drive or Gmail trigger, a Sheets row lookup and a loop. | `zoom_joiner_lesson` for Zoom sessions |
| Confluence: draft a course when a new space is created | Confluence (Server and Cloud) has no New Space trigger. ClassroomIO's app would also need a Create Course action. | None |
| Confluence: launch an onboarding cohort for each new customer space | Confluence has no New Space trigger. ClassroomIO's app would also need a Create Cohort action. | None |
