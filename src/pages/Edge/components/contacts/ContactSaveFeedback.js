import React, { useEffect, useState } from "react";
import { Alert, Button, Input } from "reactstrap";
import { fetchMatterRole } from "../../apis";

const matchType = (t1, t2) => {
  if (!t1 || !t2) return false;
  return (
    t1.toString().toLowerCase().replace(/[_s-]/g, "") ===
    t2.toString().toLowerCase().replace(/[_s-]/g, "")
  );
};

export const useMatterContactRoles = (matterId, matterType, matterSubType) => {
  const [roleList, setRoleList] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);

  useEffect(() => {
    if (!matterId) {
      setRoleList([]);
      setSelectedRoles([]);
      return;
    }

    let cancelled = false;
    const loadRoles = async () => {
      let list = JSON.parse(window.localStorage.getItem("matterContactRole"));
      if (!list || !Array.isArray(list) || list.length === 0 || !list[0]?.contactRoleList) {
        try {
          const res = await fetchMatterRole();
          if (res?.data?.success && res?.data?.data?.matterTypeList) {
            list = res.data.data.matterTypeList;
            window.localStorage.setItem("matterContactRole", JSON.stringify(list));
          }
        } catch (err) {
          console.error("Failed to fetch matter roles from API", err);
        }
      }

      if (!cancelled && list && Array.isArray(list)) {
        const matched = list.filter(
          (d) => matchType(d.type, matterType) && matchType(d.subType, matterSubType)
        );
        if (matched && matched[0]?.contactRoleList?.length > 0) {
          setRoleList(matched[0].contactRoleList);
        }
      }
    };

    loadRoles();
    return () => {
      cancelled = true;
    };
  }, [matterId, matterType, matterSubType]);

  const toggleRole = (roleName) => {
    setSelectedRoles((prev) =>
      prev.includes(roleName)
        ? prev.filter((item) => item !== roleName)
        : [...prev, roleName]
    );
  };

  return { roleList, selectedRoles, setSelectedRoles, toggleRole };
};

export const MatterRoleSection = ({
  matterId,
  roleList,
  selectedRoles,
  onToggleRole,
  submitted,
}) => {
  if (!matterId) return null;

  return (
    <div className="row mt-3 px-2">
      <div className="col-12">
        <label className="form-label fw-semibold">
          Matter Role <span className="text-danger">*</span>
        </label>
        <div className="d-flex flex-wrap gap-3">
          {roleList.map((role) => (
            <label
              key={role.roleName}
              className="d-flex align-items-center gap-2 mb-0 pe-cursor"
            >
              <Input
                type="checkbox"
                checked={selectedRoles.includes(role.roleName)}
                onChange={() => onToggleRole(role.roleName)}
                style={
                  submitted && selectedRoles.length === 0
                    ? { borderColor: "#f06548" }
                    : {}
                }
              />
              <span>{role.roleName}</span>
            </label>
          ))}
        </div>
        {submitted && selectedRoles.length === 0 && (
          <small className="text-danger d-block mt-1">
            Please select at least one matter role.
          </small>
        )}
      </div>
    </div>
  );
};

export const ContactDuplicateBanner = ({
  errorMsg,
  matches = [],
  isWarning = false,
  onBackToSearch,
  onConfirmSaveAnyway,
  disabled = false,
}) => {
  if (!errorMsg) return null;

  return (
    <Alert color={isWarning ? "warning" : "danger"} className="mt-3">
      <div className="fw-semibold">{errorMsg}</div>
      {matches && matches.length > 0 && (
        <ul className="mb-2 mt-2 ps-3 small">
          {matches.map((m, idx) => {
            const name = [m.firstName, m.middleName, m.lastName]
              .filter(Boolean)
              .join(" ");
            const extras = [
              m.contactCode ? `Code: ${m.contactCode}` : null,
              m.emailId1 || null,
              m.phoneNumber1 || m.mobilePhoneNumber || null,
              m.dateOfBirth ? `DOB: ${String(m.dateOfBirth).slice(0, 10)}` : null,
              m.reason || null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={`${m.contactType || "C"}-${m.contactId || idx}`}>
                <strong>{name}</strong>
                {extras ? ` — ${extras}` : ""}
              </li>
            );
          })}
        </ul>
      )}
      <div className="d-flex gap-2 mt-2 flex-wrap">
        {isWarning && onConfirmSaveAnyway && (
          <Button
            type="button"
            color="warning"
            size="sm"
            disabled={disabled}
            onClick={onConfirmSaveAnyway}
          >
            Save Anyway
          </Button>
        )}
        {onBackToSearch && (
          <Button
            type="button"
            color="secondary"
            size="sm"
            disabled={disabled}
            onClick={onBackToSearch}
          >
            Back to Search
          </Button>
        )}
      </div>
    </Alert>
  );
};
