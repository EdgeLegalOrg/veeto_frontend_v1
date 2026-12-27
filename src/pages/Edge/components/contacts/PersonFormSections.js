import React from "react";
import ContactFormLayout from "./ContactFormLayout";

const mainFields = [
  "role", "gender", "salutation",
  "firstName", "middleName", "lastName",
  "mobilePhoneNumber", "phoneNumber1", "phoneNumber2",
  "faxNumber", "website", "emailId1",
];
const additionalFields = [
  "emailId2", "companyId", "organisationId", "placeOfBirth", "dateOfBirth",
  "countryOfBirth", "nationality", "passportNumber", "occupation",
];

/** Match the Person form's grouped rows without sharing add/edit save state. */
export default function PersonFormSections(props) {
  return (
    <ContactFormLayout
      {...props}
      fieldGroups={[
        { names: mainFields, columns: 3 },
        { names: additionalFields, columns: 4 },
      ]}
    />
  );
}
