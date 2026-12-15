import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner, Table } from "reactstrap";
import Select from "react-select";
import { toast } from "react-toastify";
import { allContacts, executePersonMerge, getContactDetails, previewPersonMerge } from "../../apis";
import LoadingPage from "../../utils/LoadingPage";
import "./MergePersonModal.css";

const MERGEABLE_FIELDS = [
  { key: "role", label: "Role" },
  { key: "salutation", label: "Salutation" },
  { key: "gender", label: "Gender" },
  { key: "firstName", label: "First Name" },
  { key: "middleName", label: "Middle Name" },
  { key: "lastName", label: "Last Name" },
  { key: "dateOfBirth", label: "Date of Birth" },
  { key: "placeOfBirth", label: "Place of Birth" },
  { key: "countryOfBirth", label: "Country of Birth" },
  { key: "nationality", label: "Nationality" },
  { key: "passportNumber", label: "Passport Number" },
  { key: "occupation", label: "Occupation" },
  { key: "practiceCertNumber", label: "Practice Cert Number" },
  { key: "abn", label: "ABN" },
  { key: "organisationId", label: "Company / Organisation ID" },
  { key: "emailId1", label: "Email 1" },
  { key: "emailId2", label: "Email 2" },
  { key: "phoneNumber1", label: "Phone 1" },
  { key: "phoneNumber2", label: "Phone 2" },
  { key: "mobilePhoneNumber", label: "Mobile Phone" },
  { key: "faxNumber", label: "Fax" },
  { key: "website", label: "Website" },
  { key: "personComments", label: "Comments" },
  { key: "commAddress1", label: "Street Address 1" },
  { key: "commAddress2", label: "Street Address 2" },
  { key: "commAddress3", label: "Street Address 3" },
  { key: "commCity", label: "Street Suburb" },
  { key: "commState", label: "Street State" },
  { key: "commPostCode", label: "Street Post Code" },
  { key: "commCountry", label: "Street Country" },
  { key: "mailingAddress1", label: "Postal Address 1" },
  { key: "mailingAddress2", label: "Postal Address 2" },
  { key: "mailingAddress3", label: "Postal Address 3" },
  { key: "mailingCity", label: "Postal Suburb" },
  { key: "mailingState", label: "Postal State" },
  { key: "mailingPostCode", label: "Postal Post Code" },
  { key: "mailingCountry", label: "Postal Country" },
];

const formatVal = (key, val) => {
  if (val === null || val === undefined || val === "") return "";
  if (key === "dateOfBirth") return String(val).slice(0, 10);
  return String(val).trim();
};

const formatPersonName = (p) => [p?.firstName, p?.middleName, p?.lastName].filter(Boolean).join(" ").trim() || "Unnamed Person";

const PersonSummary = ({ person, label, contactCode }) => (
  <div className="border rounded p-3 h-100">
    <div className="small text-muted mb-1">{label}</div>
    <div className="fw-semibold">{formatPersonName(person)}</div>
    <dl className="mb-0 small">
      {[
        ["Contact", contactCode || person.contactCode || (person.id ? `#${person.id}` : "")],
        ["Email", person.emailId1 || person.emailId2],
        ["Phone", person.mobilePhoneNumber || person.phoneNumber1 || person.phoneNumber2],
        ["Date of birth", person.dateOfBirth ? String(person.dateOfBirth).slice(0, 10).split("-").reverse().join("/") : ""],
        ["Address", [person.commAddress1, person.commAddress2, person.commAddress3, person.commCity,
          person.commState, person.commPostCode, person.commCountry].filter(Boolean).join(", ")],
      ].filter(([, value]) => value).map(([key, value]) => (
        <div key={key} className="mt-1"><dt className="d-inline">{key}: </dt><dd className="d-inline text-break">{value}</dd></div>
      ))}
    </dl>
  </div>
);

const MergePersonModal = ({ isOpen, toggle, sourcePerson, onMerged }) => {
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchPage, setSearchPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);

  const [targetPerson, setTargetPerson] = useState(null);
  const [reviewSource, setReviewSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");

  const [fieldChoices, setFieldChoices] = useState({});
  const [matterResolutions, setMatterResolutions] = useState({});
  const [custodyResolutions, setCustodyResolutions] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const searchSeqRef = useRef(0);
  const previewSeqRef = useRef(0);
  const searchBusyRef = useRef(false);
  const sourceId = sourcePerson?.id;

  useEffect(
    () => () => {
      searchSeqRef.current++;
      previewSeqRef.current++;
    },
    [isOpen, sourceId],
  );

  const resetReview = () => {
    previewSeqRef.current++;
    setTargetPerson(null);
    setReviewSource(null);
    setPreview(null);
    setPreviewError("");
    setLoadingPreview(false);
    setFieldChoices({});
    setMatterResolutions({});
    setCustodyResolutions({});
  };

  const runSearch = async (query, page = 0) => {
    const trimmed = query.trim();
    if (!isOpen || !sourceId || trimmed.length < 2) return;
    const seq = ++searchSeqRef.current;
    searchBusyRef.current = true;
    setSearching(true);
    setSearchError("");
    try {
      const { data } = await allContacts({ textField: trimmed, contactType: "PERSON", excludeArchived: true, pageNo: page, pageSize: 25 });
      if (seq !== searchSeqRef.current) return;
      if (data?.success) {
        const raw = data?.data?.contactLists || [];
        const list = raw.filter((c) => c.contactId != null && Number(c.contactId) !== Number(sourceId));
        setSearchResults((previous) => [...new Map((page === 0 ? list : [...previous, ...list])
          .map((contact) => [contact.contactId, contact])).values()]);
        setSearchPage(page);
        const pagination = data.metadata?.page;
        setHasMore(pagination?.totalPages != null ? page + 1 < pagination.totalPages : raw.length === 25);
        setHasSearched(true);
      } else {
        if (page === 0) setSearchResults([]);
        setSearchError(data?.error?.message || "Failed to search contacts.");
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      console.error(err);
      if (page === 0) setSearchResults([]);
      setSearchError("Failed to search contacts. Please try again.");
    } finally {
      if (seq === searchSeqRef.current) {
        searchBusyRef.current = false;
        setSearching(false);
      }
    }
  };

  useEffect(() => {
    if (!isOpen || !sourceId || searchText.trim().length < 2 || selectedCandidate) return undefined;
    // Typing stays responsive; only the latest query is sent after a short pause.
    const timer = setTimeout(() => runSearch(searchText), 300);
    return () => clearTimeout(timer);
    // Search state changes must not restart the debounce timer.
  }, [searchText, sourceId, isOpen, selectedCandidate]);

  useEffect(() => {
    searchSeqRef.current++;
    searchBusyRef.current = false;
    setSearchText("");
    setSearchResults([]);
    setSelectedCandidate(null);
    setSearching(false);
    setHasSearched(false);
    setSearchError("");
    setHasMore(false);
    setSearchPage(0);
    resetReview();
    // A different source or modal session must start with an empty review.
  }, [isOpen, sourceId]);

  const selectTarget = async (candidate) => {
    resetReview();
    if (!sourceId || !candidate?.contactId || Number(sourceId) === Number(candidate.contactId)) {
      setPreviewError("Select a different valid Person contact before preparing the merge.");
      return;
    }
    const sequence = ++previewSeqRef.current;
    setLoadingPreview(true);
    setPreviewError("");
    setPreview(null);
    setTargetPerson(null);
    try {
      // Compare the actual saved records, rather than the source's older edit form.
      const [sourceRes, detailRes, previewRes] = await Promise.all([
        getContactDetails(sourceId, "person"),
        getContactDetails(candidate.contactId, "person"),
        previewPersonMerge(sourceId, candidate.contactId),
      ]);

      if (sequence !== previewSeqRef.current) return;
      if (!sourceRes?.data?.success || Number(sourceRes?.data?.data?.id) !== Number(sourceId)) throw new Error("Unable to load source Person details.");

      if (!detailRes?.data?.success || Number(detailRes?.data?.data?.id) !== Number(candidate.contactId)) {
        throw new Error(detailRes?.data?.error?.message || "Unable to load target Person details.");
      }
      // Keep the selected details visible even if eligibility or freshness review fails.
      setTargetPerson(detailRes.data.data);
      setReviewSource(sourceRes.data.data);
      if (!previewRes?.data?.success || !previewRes?.data?.data) {
        throw new Error(previewRes?.data?.error?.message || "Unable to preview merge.");
      }

      const loadedTarget = detailRes.data.data;
      const loadedPreview = previewRes.data.data;
      const loadedSource = sourceRes.data.data;
      if (loadedSource.checksum !== loadedPreview.sourceChecksum || loadedTarget.checksum !== loadedPreview.targetChecksum) {
        throw new Error("Contact details changed while preparing the review. Select the target again to refresh it.");
      }

      // Default to target values, filling blank target fields from source.
      const initialChoices = {};
      MERGEABLE_FIELDS.forEach(({ key }) => {
        const srcVal = formatVal(key, loadedSource?.[key]);
        const tgtVal = formatVal(key, loadedTarget?.[key]);
        initialChoices[key] = !tgtVal && srcVal ? "SOURCE" : "TARGET";
      });

      const initialMatterRes = {};
      (loadedPreview.matterConflicts || []).forEach((c) => {
        initialMatterRes[`${c.matterId}::${c.contactRole}`] = c.targetPrimaryContact;
      });

      const initialCustodyRes = {};
      (loadedPreview.custodyConflicts || []).forEach((c) => {
        // A target without a role defaults to None, even when the source has one.
        initialCustodyRes[c.safeCustodyPacketId] = {
          contactRole: c.targetRole ?? "",
          primaryContact: c.targetPrimaryContact,
        };
      });

      setTargetPerson(loadedTarget);
      setReviewSource(loadedSource);
      setPreview(loadedPreview);
      setFieldChoices(initialChoices);
      setMatterResolutions(initialMatterRes);
      setCustodyResolutions(initialCustodyRes);
    } catch (err) {
      if (sequence !== previewSeqRef.current) return;
      console.error(err);
      setPreviewError(err.message || "Unable to load merge preview.");
    } finally {
      if (sequence === previewSeqRef.current) setLoadingPreview(false);
    }
  };

  const fieldComparisons = useMemo(() => {
    if (!reviewSource || !targetPerson) return [];
    return MERGEABLE_FIELDS.map(({ key, label }) => {
      const srcVal = formatVal(key, reviewSource[key]);
      const tgtVal = formatVal(key, targetPerson[key]);
      const differs = srcVal !== tgtVal;
      const nonBlankDiff = Boolean(srcVal) && Boolean(tgtVal) && srcVal !== tgtVal;
      return { key, label, srcVal, tgtVal, differs, nonBlankDiff };
    }).filter((row) => row.differs);
  }, [reviewSource, targetPerson]);

  const handleConfirmMerge = async () => {
    if (submitting || loadingPreview || !preview || !reviewSource?.id || !targetPerson?.id || !preview.freshnessToken) return;
    setSubmitting(true);
    setPreviewError("");
    try {
      const payload = {
        sourcePersonId: reviewSource.id,
        targetPersonId: targetPerson.id,
        freshnessToken: preview.freshnessToken,
        fieldChoices,
        matterConflictResolutions: (preview.matterConflicts || []).map((c) => ({
          matterId: c.matterId,
          contactRole: c.contactRole,
          primaryContact: Boolean(matterResolutions[`${c.matterId}::${c.contactRole}`]),
        })),
        custodyConflictResolutions: (preview.custodyConflicts || []).map((c) => ({
          safeCustodyPacketId: c.safeCustodyPacketId,
          // Empty string is the explicit None choice; || would discard it.
          contactRole: custodyResolutions[c.safeCustodyPacketId]?.contactRole ?? c.targetRole ?? "",
          primaryContact: Boolean(custodyResolutions[c.safeCustodyPacketId]?.primaryContact),
        })),
      };

      const { data } = await executePersonMerge(payload);
      if (data?.success) {
        toast.success("Person contacts merged successfully.");
        onMerged(targetPerson.id);
      } else {
        const msg = data?.error?.message || "Merge failed. Please review and try again.";
        setPreviewError(msg);
        toast.error(msg);
      }
    } catch (err) {
      console.error(err);
      const msg = err?.response?.data?.error?.message || "Merge failed. Please try again.";
      setPreviewError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} toggle={submitting ? undefined : toggle} className="merge-person-modal" backdrop="static" scrollable centered>
      <ModalHeader toggle={submitting ? undefined : toggle} className="bg-light p-3">
        Merge Person Contact: {formatPersonName(sourcePerson)}
      </ModalHeader>
      <ModalBody>
        <Alert color="warning">
          <strong>No Undo:</strong> Merging transfers matter, attachment and safe custody links from{" "}
          <strong>{formatPersonName(sourcePerson)}</strong> to the selected target Person and permanently archives the source contact. This
          action cannot be undone. Organisation representative links remain unchanged.
        </Alert>

        <div className="mb-3">
          <label htmlFor="merge-target-person" className="form-label fw-semibold">Target Person to retain</label>
          <Select
            inputId="merge-target-person"
            aria-describedby="merge-target-help"
            placeholder="Type at least 2 characters to search"
            value={selectedCandidate ? { value: selectedCandidate.contactId, label: formatPersonName(selectedCandidate), contact: selectedCandidate } : null}
            inputValue={searchText}
            options={searchResults.map((contact) => ({ value: contact.contactId, label: formatPersonName(contact), contact }))}
            filterOption={null}
            isClearable
            isDisabled={submitting || !sourceId}
            isLoading={searching}
            maxMenuHeight={240}
            menuPlacement="auto"
            menuPosition="fixed"
            menuShouldScrollIntoView={false}
            styles={{ menu: (base) => ({ ...base, zIndex: 1100 }) }}
            onInputChange={(value, { action }) => {
              if (action !== "input-change") return;
              searchSeqRef.current++;
              searchBusyRef.current = false;
              setSearching(false);
              setSearchResults([]);
              setHasSearched(false);
              setSearchError("");
              setHasMore(false);
              setSearchPage(0);
              setSelectedCandidate(null);
              resetReview();
              setSearchText(value);
            }}
            onChange={(option) => {
              searchSeqRef.current++;
              searchBusyRef.current = false;
              setSearching(false);
              setSearchText("");
              setSearchResults([]);
              setHasSearched(false);
              setSearchError("");
              setHasMore(false);
              setSelectedCandidate(option?.contact || null);
              if (option) selectTarget(option.contact);
              else resetReview();
            }}
            onMenuScrollToBottom={() => {
              if (hasMore && !searchBusyRef.current && !searchError && !selectedCandidate)
                runSearch(searchText, searchPage + 1);
            }}
            noOptionsMessage={() => searchText.trim().length < 2 ? "Type at least 2 characters"
              : searchError ? "Unable to search. Use Retry search below."
                : searching || !hasSearched ? "Searching…" : "No eligible Person contacts found"}
            formatOptionLabel={({ contact, label }, { context }) => context === "value" ? label : (
              <div>
                <div className="fw-semibold">{label}</div>
                <div className="small text-muted text-break">
                  {[contact.contactCode || `#${contact.contactId}`, contact.emailId1,
                    contact.mobilePhoneNumber || contact.phoneNumber1].filter(Boolean).join(" · ")}
                </div>
              </div>
            )}
          />
          <div id="merge-target-help" className="form-text">Search by name, email, phone or contact code. Only active Person contacts in this site are shown. Scroll for more results.</div>
          {searchError && <Alert color="danger" className="mt-2 mb-0">{searchError}{" "}
            <Button color="link" size="sm" disabled={searching} onClick={() => runSearch(searchText, hasSearched ? searchPage + 1 : 0)}>
              Retry search
            </Button>
          </Alert>}
        </div>

        {!sourceId && <Alert color="danger">Source contact details are unavailable. Close this window and reload the contact.</Alert>}
        <div className={`merge-person-summaries mb-3${targetPerson || selectedCandidate ? " merge-person-summaries--pair" : ""}`}>
          {sourcePerson && <PersonSummary person={reviewSource || sourcePerson} label="Source — archived after merge" />}
          {(targetPerson || selectedCandidate) && <PersonSummary person={targetPerson || selectedCandidate} contactCode={selectedCandidate?.contactCode} label="Target — retained after merge" />}
        </div>
        {loadingPreview && <div role="status" className="mb-3"><Spinner size="sm" className="me-2" />Loading contact details and merge review…</div>}

        {previewError && (
          <Alert color="danger" className="mt-3">
            {previewError}
          </Alert>
        )}

        {targetPerson && preview && (
          <div>
            <h6 className="fw-semibold">Affected Records Summary</h6>
            <div className="d-flex flex-wrap gap-2 mb-3">
              <Badge color="primary">Matter Links: {preview.counts?.matterLinks ?? 0}</Badge>
              <Badge color="info">Different-Role Transfers: {preview.counts?.matterDifferentRoleTransfers ?? 0}</Badge>
              <Badge color="secondary">Same-Role Consolidations: {preview.counts?.matterSameRoleConsolidations ?? 0}</Badge>
              <Badge color="primary">Attachments: {preview.counts?.contactAttachments ?? 0}</Badge>
              <Badge color="primary">Custody Links: {preview.counts?.safeCustodyLinks ?? 0}</Badge>
              <Badge color="primary">Custody Receipts: {preview.counts?.safeCustodyReceipts ?? 0}</Badge>
            </div>

            <h6 className="fw-semibold">Field Comparison</h6>
            {fieldComparisons.length === 0 ? (
              <p className="text-muted small">No field differences detected; target values will be retained.</p>
            ) : (
              <Table bordered size="sm" responsive>
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Source Value</th>
                    <th>Target Value</th>
                    <th>Keep</th>
                  </tr>
                </thead>
                <tbody>
                  {fieldComparisons.map((row) => (
                    <tr key={row.key} className={row.nonBlankDiff ? "table-warning" : ""}>
                      <td>{row.label}</td>
                      <td>{row.srcVal || <span className="text-muted">—</span>}</td>
                      <td>{row.tgtVal || <span className="text-muted">—</span>}</td>
                      <td>
                        <div className="d-flex gap-3">
                          <label className="mb-0">
                            <Input
                              type="radio"
                              name={`field-${row.key}`}
                              checked={fieldChoices[row.key] !== "SOURCE"}
                              onChange={() => setFieldChoices((prev) => ({ ...prev, [row.key]: "TARGET" }))}
                            />{" "}
                            Target
                          </label>
                          <label className="mb-0">
                            <Input
                              type="radio"
                              name={`field-${row.key}`}
                              checked={fieldChoices[row.key] === "SOURCE"}
                              onChange={() => setFieldChoices((prev) => ({ ...prev, [row.key]: "SOURCE" }))}
                            />{" "}
                            Source
                          </label>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}

            {(preview.matterConflicts || []).length > 0 && (
              <div className="mt-3">
                <h6 className="fw-semibold">Matter Same-Role Primary Contact Conflicts</h6>
                <Table bordered size="sm" responsive>
                  <thead>
                    <tr>
                      <th>Matter</th>
                      <th>Role</th>
                      <th>Primary Contact Choice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.matterConflicts.map((c) => {
                      const key = `${c.matterId}::${c.contactRole}`;
                      return (
                        <tr key={key}>
                          <td>{c.matterNumber || c.matterId}</td>
                          <td>{c.contactRole}</td>
                          <td>
                            <div className="d-flex gap-3">
                              <label className="mb-0">
                                <Input
                                  type="radio"
                                  name={`matter-${key}`}
                                  checked={Boolean(matterResolutions[key]) === c.targetPrimaryContact}
                                  onChange={() => setMatterResolutions((prev) => ({ ...prev, [key]: c.targetPrimaryContact }))}
                                />{" "}
                                Target ({c.targetPrimaryContact ? "Primary" : "Not Primary"})
                              </label>
                              <label className="mb-0">
                                <Input
                                  type="radio"
                                  name={`matter-${key}`}
                                  checked={Boolean(matterResolutions[key]) === c.sourcePrimaryContact}
                                  onChange={() => setMatterResolutions((prev) => ({ ...prev, [key]: c.sourcePrimaryContact }))}
                                />{" "}
                                Source ({c.sourcePrimaryContact ? "Primary" : "Not Primary"})
                              </label>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}

            {(preview.custodyConflicts || []).length > 0 && (
              <div className="mt-3">
                <h6 className="fw-semibold">Safe Custody Overlapping Packet Conflicts</h6>
                <Table bordered size="sm" responsive>
                  <thead>
                    <tr>
                      <th>Packet</th>
                      <th>Role to Keep</th>
                      <th>Primary Contact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.custodyConflicts.map((c) => {
                      const current = custodyResolutions[c.safeCustodyPacketId] || {};
                      return (
                        <tr key={c.safeCustodyPacketId}>
                          <td>{c.packetNumber || c.safeCustodyPacketId}</td>
                          <td>
                            <div className="d-flex gap-3">
                              <label className="mb-0">
                                <Input
                                  type="radio"
                                  name={`custody-role-${c.safeCustodyPacketId}`}
                                  checked={current.contactRole === (c.targetRole || "")}
                                  onChange={() =>
                                    setCustodyResolutions((prev) => ({
                                      ...prev,
                                      [c.safeCustodyPacketId]: { ...prev[c.safeCustodyPacketId], contactRole: c.targetRole || "" },
                                    }))
                                  }
                                />{" "}
                                Target ({c.targetRole || "None"})
                              </label>
                              <label className="mb-0">
                                <Input
                                  type="radio"
                                  name={`custody-role-${c.safeCustodyPacketId}`}
                                  checked={current.contactRole === (c.sourceRole || "")}
                                  onChange={() =>
                                    setCustodyResolutions((prev) => ({
                                      ...prev,
                                      [c.safeCustodyPacketId]: { ...prev[c.safeCustodyPacketId], contactRole: c.sourceRole || "" },
                                    }))
                                  }
                                />{" "}
                                Source ({c.sourceRole || "None"})
                              </label>
                            </div>
                          </td>
                          <td>
                            <label className="mb-0">
                              <Input
                                type="checkbox"
                                checked={Boolean(current.primaryContact)}
                                onChange={(e) =>
                                  setCustodyResolutions((prev) => ({
                                    ...prev,
                                    [c.safeCustodyPacketId]: { ...prev[c.safeCustodyPacketId], primaryContact: e.target.checked },
                                  }))
                                }
                              />{" "}
                              Primary
                            </label>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        )}

        {submitting && <LoadingPage />}
      </ModalBody>
      <ModalFooter>
        <Button color="light" disabled={submitting} onClick={toggle}>
          Cancel
        </Button>
        <Button color="danger" disabled={submitting || loadingPreview || !reviewSource?.id || !targetPerson?.id || !preview?.freshnessToken} onClick={handleConfirmMerge}>
          {submitting ? "Merging..." : "Confirm Merge"}
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default MergePersonModal;
