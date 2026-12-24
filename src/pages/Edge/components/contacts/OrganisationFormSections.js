import React from "react";
import ContactFormLayout from "./ContactFormLayout";

const fieldGroups = [
  { names: ["legalName", "subType", "title"], columns: 3 },
  { names: ["phoneNumber1", "phoneNumber2", "mobilePhoneNumber", "faxNumber"], columns: 4 },
  { names: ["emailId1", "emailId2", "website"], columns: 3 },
  { names: ["representativeId", "abn", "acn"], columns: 3 },
];

export default function OrganisationFormSections(props) {
  return <ContactFormLayout {...props} fieldGroups={fieldGroups} />;
}
