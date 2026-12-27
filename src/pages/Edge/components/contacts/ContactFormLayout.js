import React from "react";
import "./PersonFormSections.css";

/** Shared contact layout; callers retain field values, permissions and save logic. */
export default function ContactFormLayout({ children, fieldGroups, conflictCheck, postalAddressToggle }) {
  const fields = new Map(
    React.Children.toArray(children)
      .filter(React.isValidElement)
      .map(field => [field.props.name, field])
  );
  const grid = (names, columns = 3) => (
    <div className={`person-form-grid person-form-grid-${columns}`}>
      {names.filter(name => fields.has(name)).map(name => (
        <div className="person-form-field" key={name}>{fields.get(name)}</div>
      ))}
    </div>
  );

  return (
    <div className="person-form-sections">
      {fieldGroups.map(({ names, columns }, index) => (
        <React.Fragment key={index}>
          {grid(names, columns)}
          {index === 0 && conflictCheck}
        </React.Fragment>
      ))}
      {fields.has("personComments") && (
        <div className="person-form-comments">{fields.get("personComments")}</div>
      )}
      {["comm", "mailing"].map(prefix => (
        <section className="person-form-address" key={prefix}>
          <div className="person-form-section-header">
            <h5>{prefix === "comm" ? "Street Address" : "Postal Address"}</h5>
            {prefix === "mailing" && postalAddressToggle}
          </div>
          {grid([1, 2, 3].map(number => `${prefix}Address${number}`))}
          {grid(["City", "State", "PostCode", "Country"].map(field => `${prefix}${field}`), 4)}
        </section>
      ))}
    </div>
  );
}
