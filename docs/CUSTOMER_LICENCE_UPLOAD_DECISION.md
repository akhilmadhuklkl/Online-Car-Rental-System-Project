# Customer Driving-Licence Upload Decision

## Decision

Rove’s current portfolio demo does not need a driving-licence or government-ID upload flow. Do not collect or store scans or photos of these documents in this version.

## Current booking behavior

- A customer selects one car and rental dates, reviews the estimate, and continues through the existing account flow.
- The sample rental terms tell customers to bring a valid driving licence and photo ID to vehicle pickup.
- The customer booking API has no document field, and the application does not store licence or ID images.
- The portfolio demo does not provide a real dealer-side identity-verification process.

## Why uploads are deferred

Collecting identity documents without a defined verification step would add sensitive personal data without improving the current demo. A real upload feature would also need private storage, narrowly scoped access, retention and deletion rules, and an operational process for handling the documents.

## Revisit conditions for a real rental service

Before enabling uploads for real rentals, define the business need and document-handling process with the participating rental providers. At minimum, specify:

- Which document details are necessary and which can be checked in person instead.
- Which authorized roles can view a document and for which booking.
- Accepted file types and size limits, server-side validation, malware scanning, and safe private storage.
- Encryption, access logging, customer notice and consent, retention duration, and verified deletion.
- How customers can correct or remove a document and how staff handle suspected exposure.

Until those decisions are made and the controls are implemented and tested, keep the booking flow free of document uploads.
