import React, { useState, useEffect, useRef, Fragment } from "react";
import { Alert, Badge, Button, Input } from "reactstrap";
import { allContacts, linkMatterContact, fetchMatterRole } from "../../../apis";
import LoadingPage from "../../../utils/LoadingPage";
import ConflictCheckBadge from "../../customComponents/ConflictCheckBadge";
import { toast } from "react-toastify";

const initialData = {
  contactId: "",
  contactType: "",
  contactRole: "",
};

const formatContactName = (contact) => {
  if (!contact) return "";
  if (contact.contactType === "ORGANISATION") {
    return contact.organisation || "";
  }
  const middle = contact.middleName ? ` ${contact.middleName} ` : " ";
  return `${contact.firstName || ""}${middle}${contact.lastName || ""}`
    .replace(/\s+/g, " ")
    .trim();
};

const formatDob = (dob) => {
  if (!dob) return "";
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return String(dob);
  return parsed.toISOString().slice(0, 10);
};

const LinkContactPage = (props) => {
  const { refresh, isReload, setIsReload } = props;
  const [data, setData] = useState(props.data);
  const [formData, setFormData] = useState(initialData);
  const [selectedContact, setSelectedContact] = useState(null);
  const [searchText, setSearchText] = useState("");
  const [results, setResults] = useState([]);
  const [searchPage, setSearchPage] = useState(0);
  const [totalResults, setTotalResults] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hasCompletedSearch, setHasCompletedSearch] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [roleList, setRoleList] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const searchSeqRef = useRef(0);
  useEffect(() => () => { ++searchSeqRef.current; }, []);

  const matchType = (t1, t2) => {
    if (!t1 || !t2) return false;
    return (
      t1.toString().toLowerCase().replace(/[_s-]/g, "") ===
      t2.toString().toLowerCase().replace(/[_s-]/g, "")
    );
  };

  const fetchRoles = async (arg) => {
    if (!arg) return;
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

    if (list && Array.isArray(list)) {
      const roles = list.filter(
        (d) => matchType(d.type, arg.type) && matchType(d.subType, arg.subType)
      );
      if (roles && roles[0]?.contactRoleList?.length > 0) {
        setRoleList(roles[0]?.contactRoleList);
      }
    }
  };

  const runSearch = async (queryText = searchText, page = 0) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setSearchError("Enter at least 2 characters to search.");
      setHasCompletedSearch(false);
      setResults([]);
      return;
    }

    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError("");
    if (page === 0) {
      setHasCompletedSearch(false);
      setResults([]);
      setSearchPage(0);
      setTotalResults(0);
      setHasMore(false);
      setSelectedContact(null);
      setFormData(initialData);
    }

    try {
      const res = await allContacts({
        textField: trimmed,
        excludeArchived: true,
        pageNo: page,
        pageSize: 25,
      });

      // Ignore stale responses if the user typed or started a newer search.
      if (seq !== searchSeqRef.current) {
        return;
      }

      if (res?.data?.success) {
        const list = res?.data?.data?.contactLists ?? [];
        // Append later pages without dropping existing selections or repeating rows.
        setResults((previous) => {
          const combined = page === 0 ? list : [...previous, ...list];
          return [...new Map(combined.map((contact) => [`${contact.contactType}-${contact.contactId}`, contact])).values()];
        });
        const pagination = res.data.metadata?.page;
        setSearchPage(page);
        setTotalResults(pagination?.totalRecords ?? (page * 25 + list.length));
        setHasMore(pagination?.totalPages != null ? page + 1 < pagination.totalPages : list.length === 25);
        setHasCompletedSearch(true);
        setSearchError("");
      } else {
        if (page === 0) {
          setResults([]);
          setHasCompletedSearch(false);
        }
        setSearchError(res?.data?.error?.message || "Failed to search contacts.");
      }
    } catch (error) {
      if (seq !== searchSeqRef.current) {
        return;
      }
      console.error("Contact search failed:", error);
      if (page === 0) {
        setResults([]);
        setHasCompletedSearch(false);
      }
      setSearchError("Failed to search contacts. Please try again.");
    } finally {
      if (seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  };

  // Debounce requests while typing. Input changes invalidate older responses immediately.
  useEffect(() => {
    if (searchText.trim().length < 2) return;
    const timer = setTimeout(() => runSearch(searchText), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (isReload) {
      if (setIsReload) setIsReload(false);
      if (searchText.trim()) {
        runSearch(searchText);
      }
    }
  }, [isReload]);

  useEffect(() => {
    setData(props.data);
    fetchRoles(props.data);
  }, [props.data]);

  const handleSearchInputChange = (e) => {
    const val = e.target.value;
    // Invalidate any in-flight search and hide Add buttons until a new search completes.
    searchSeqRef.current += 1;
    setSearchText(val);
    setSearchPage(0);
    setTotalResults(0);
    setHasMore(false);
    setSearching(false);
    setHasCompletedSearch(false);
    setSearchError("");
    setResults([]);
    setSelectedContact(null);
    setFormData(initialData);
  };

  const handleSelectResult = (contact) => {
    setSelectedContact(contact);
    setFormData({
      ...formData,
      contactId: contact.contactId,
      contactType: contact.contactType,
    });
  };

  const handleSelect = (id) => {
    const selectedIndex = selectedRoles.indexOf(id);
    let newSelected = [];
    if (selectedIndex === -1) {
      newSelected = newSelected.concat(selectedRoles, id);
    } else if (selectedIndex === 0) {
      newSelected = newSelected.concat(selectedRoles.slice(1));
    } else if (selectedIndex === selectedRoles.length - 1) {
      newSelected = newSelected.concat(selectedRoles.slice(0, -1));
    } else {
      newSelected = newSelected.concat(
        selectedRoles.slice(0, selectedIndex),
        selectedRoles.slice(selectedIndex + 1)
      );
    }
    setSelectedRoles(newSelected);
  };

  const isSelected = (id) => selectedRoles.indexOf(id) !== -1;

  const parseSubmitData = () => {
    setSubmitted(true);
    if (!formData || !formData.contactId || !formData.contactType) {
      toast.warning("Please search and select a contact to link.");
      return;
    }
    if (selectedRoles.length === 0) {
      toast.warning("Please select at least one role checkbox.");
      return;
    }

    const req = {
      matterId: data.id,
      contactId: formData.contactId,
      contactType: formData.contactType,
      contactRoleList: selectedRoles,
    };
    handleSubmit(req);
  };

  const handleSubmit = async (listData) => {
    if (loading) return;
    try {
      setLoading(true);
      const res = await linkMatterContact(listData);
      if (res?.data?.success) {
        refresh();
        props.closeForm();
      } else {
        toast.warning(res?.data?.error?.message || "Something went wrong, please try later.");
      }
    } catch (error) {
      toast.warning("Something went wrong, please try again later.");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const openContact = (type) => {
    const ele = document.querySelector(".customToast-popup-container");
    if (ele) {
      ele.classList.add("hide");
    }
    setTimeout(() => {
      if (type === "person") {
        props.openPerson();
      } else {
        props.openOrg();
      }
    }, 1);
  };

  const showAddButtons =
    hasCompletedSearch && !searching && !searchError && results.length === 0 && totalResults === 0;

  return (
    <Fragment>
      <div className="row mt-2">
        <div className="col-12">
          <label className="form-label fw-semibold">Search Existing Contacts</label>
          <div className="d-flex gap-2">
            <Input
              type="text"
              value={searchText}
              onChange={handleSearchInputChange}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runSearch(searchText);
                }
              }}
              placeholder="Search by name, organisation, email, phone, or contact code"
              autoComplete="off"
            />
            <Button
              type="button"
              color="primary"
              disabled={searching || searchText.trim().length < 2}
              onClick={() => runSearch(searchText)}
            >
              {searching ? "Searching..." : "Search"}
            </Button>
          </div>
          <small className="text-muted">
            Search contacts in this office before adding a new person or organisation.
          </small>
        </div>
      </div>

      {searchError && (
        <Alert color="danger" className="mt-3 mb-0">
          {searchError}
        </Alert>
      )}

      {showAddButtons && (
        <Alert color="info" className="mt-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
          <span>No matching contacts found in this office.</span>
          <div className="d-flex gap-2">
            <Button
              type="button"
              color="primary"
              size="sm"
              disabled={props.disabled}
              onClick={() => openContact("person")}
            >
              + Add Person
            </Button>
            <Button
              type="button"
              color="primary"
              size="sm"
              disabled={props.disabled}
              onClick={() => openContact("org")}
            >
              + Add Organisation
            </Button>
          </div>
        </Alert>
      )}

      {hasCompletedSearch && !searching && results.length > 0 && (
        <div className="mt-3">
          <label className="form-label fw-semibold">
            Matching Contacts ({results.length} of {totalResults})
          </label>
          <div className="list-group" style={{ maxHeight: "240px", overflowY: "auto" }}>
            {results.map((contact) => {
              const key = `${contact.contactType}-${contact.contactId}`;
              const isActive =
                formData.contactId === contact.contactId &&
                formData.contactType === contact.contactType;
              const name = formatContactName(contact);
              const details = [
                contact.contactCode ? `Code: ${contact.contactCode}` : null,
                contact.emailId1 || contact.emailId2 || null,
                contact.phoneNumber1 || contact.mobilePhoneNumber || contact.phoneNumber2 || null,
                contact.contactType === "PERSON" && contact.dateOfBirth
                  ? `DOB: ${formatDob(contact.dateOfBirth)}`
                  : null,
                contact.fullAddress || null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectResult(contact)}
                  className={`list-group-item list-group-item-action text-start ${
                    isActive ? "active" : ""
                  }`}
                >
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="fw-semibold">{name || "Unnamed contact"}</span>
                    <Badge color={isActive ? "light" : "secondary"} className={isActive ? "text-dark" : ""}>
                      {contact.contactType}
                    </Badge>
                  </div>
                  {details && (
                    <div className={`small mt-1 ${isActive ? "text-white-50" : "text-muted"}`}>
                      {details}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          {hasMore && (
            <Button
              type="button"
              color="primary"
              outline
              size="sm"
              className="mt-2"
              disabled={searching || loading}
              onClick={() => runSearch(searchText, searchPage + 1)}
            >
              Load more contacts
            </Button>
          )}
        </div>
      )}

      {selectedContact && (
        <div className="row px-1 mt-2">
          <ConflictCheckBadge name={formatContactName(selectedContact)} />
        </div>
      )}

      <div className="row mt-3">
        {roleList?.map((role) => (
          <div className="mc-roleDiv" key={role.roleName}>
            <Input
              type="checkbox"
              onChange={() => handleSelect(role.roleName)}
              checked={isSelected(role.roleName)}
              style={
                submitted && !selectedRoles?.length
                  ? { borderColor: "#f06548" }
                  : {}
              }
            />
            <p className="mb-0">{role.roleName}</p>
          </div>
        ))}
      </div>

      <div className="row mt-4">
        <div className="d-flex align-items-center justify-content-end p-2 border-top">
          <Button
            type="button"
            color="light"
            onClick={props.closeForm}
            className="mx-1"
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            color="success"
            onClick={parseSubmitData}
            className="mx-1"
            disabled={loading || !formData.contactId}
          >
            {loading ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
      {loading && <LoadingPage />}
    </Fragment>
  );
};

export default LinkContactPage;
