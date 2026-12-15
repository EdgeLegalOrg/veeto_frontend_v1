import React from "react";
import "./ToggleSwitchStyles.css";

/** Native label activation and keyboard input share one change handler. */
const ToggleSwitch = ({ checked, handleFunc, disabled = false, id, title,
  "aria-label": ariaLabel, "aria-describedby": ariaDescribedBy }) => {
  return (
    <label
      className={`switch mb-0${disabled ? " switch--disabled" : ""}`}
      // Stop row actions without handling the label's forwarded checkbox click twice.
      onClick={(event) => event.stopPropagation()}
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={Boolean(checked)}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onChange={() => {
          if (!disabled && handleFunc) handleFunc();
        }}
      />
      <span className="slider round"></span>
      <span className="labels" data-on="&#x2713;" data-off="&#x2716;"></span>
    </label>
  );
};

export default ToggleSwitch;
