import React, { useEffect, useState } from "react";
import {
  Alert, Button, Card, CardBody, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner, Table,
} from "reactstrap";
import {
  getBankAccountList, deleteTaxInvoiceLetterhead, getTaxInvoiceLetterheadImage, getTaxInvoiceLetterheads, saveTaxInvoiceLetterhead,
} from "pages/Edge/apis";
import { TextInputField } from "pages/Edge/components/InputField";
import Pagination from "../../Pagination";

const emptyForm = { name: "", assignments: [], siteDefault: false, bankAccountId: "", image: null };
const maxImageBytes = 2 * 1024 * 1024;
const imageStyle = { maxWidth: "300px", maxHeight: "90px", width: "auto", height: "auto" };

const loadMatterCatalogue = () => {
  try {
    const types = JSON.parse(window.localStorage.getItem("matterTypeList") || "[]");
    return Array.isArray(types) ? types : [];
  } catch {
    return [];
  }
};

const TaxInvoiceLetterheadsTab = () => {
  const [matterTypes] = useState(loadMatterCatalogue);
  const [letterheads, setLetterheads] = useState([]);
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [pageNo, setPageNo] = useState(0);
  const [pageSize, setPageSize] = useState(25);

  const load = async () => {
    setLoading(true);
    setListError("");
    try {
      const [heads, accounts] = await Promise.all([
        getTaxInvoiceLetterheads(), getBankAccountList({ sortOn: "bankAccountName", sortType: "ASC" }),
      ]);
      if (!accounts.data?.success) throw new Error("Unable to load bank details.");
      setLetterheads(heads.data);
      setBanks(accounts.data.data?.bankAccountInfoDetailsList || []);
    } catch (error) {
      setListError(error.response?.data?.message || "Unable to load tax invoice letterheads.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const image = form?.image || form?.savedImage || preview?.image;
  useEffect(() => {
    if (!image) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(image);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const totalPages = Math.max(1, Math.ceil(letterheads.length / pageSize));
  const currentPage = Math.min(pageNo, totalPages - 1);
  const visible = letterheads.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const typeFor = (value) => matterTypes.find((type) => type.value === value);
  const isAssignmentInCatalogue = (assignment) => {
    const type = typeFor(assignment.matterType);
    if (!type) return false;
    if (!assignment.matterSubType) return true;
    return (type.subType || []).some((item) => item.value === assignment.matterSubType);
  };
  const hasAssignment = (type, subtype = "") => form?.assignments?.some(
    (assignment) => assignment.matterType === type && assignment.matterSubType === subtype
  );
  const toggleAssignment = (type, subtype = "") => setForm((previous) => {
    const selected = previous.assignments.some(a => a.matterType === type && a.matterSubType === subtype);
    // A type-wide assignment replaces individual selections; removing it permits specific subtypes.
    const remaining = previous.assignments.filter(a => !(a.matterType === type
      && (!subtype || a.matterSubType === subtype)));
    return { ...previous, assignments: selected ? remaining : [...remaining, { matterType: type, matterSubType: subtype }] };
  });
  const removeAssignment = (target) => setForm((previous) => ({
    ...previous,
    assignments: previous.assignments.filter(
      (a) => !(a.matterType === target.matterType && a.matterSubType === target.matterSubType)
    ),
  }));
  const describeAssignment = (assignment) => {
    const type = typeFor(assignment.matterType);
    const subtype = type?.subType?.find(item => item.value === assignment.matterSubType);
    return `${type?.display || assignment.matterType} — ${assignment.matterSubType ? subtype?.display || assignment.matterSubType : "All subtypes"}`;
  };
  const staleAssignments = (form?.assignments || []).filter((assignment) => !isAssignmentInCatalogue(assignment));

  const openForm = async (letterhead = emptyForm) => {
    setDialogError("");
    setForm({
      ...letterhead,
      assignments: (letterhead.assignments || []).map((assignment) => ({
        ...assignment,
        matterType: assignment.matterType || "",
        matterSubType: assignment.matterSubType || "",
      })),
      siteDefault: !!letterhead.siteDefault,
      image: null,
      bankAccountId: letterhead.bankAccountId ?? "",
    });
    if (letterhead.id) {
      setBusy(true);
      try {
        const { data } = await getTaxInvoiceLetterheadImage(letterhead.id);
        setForm((previous) => previous?.id === letterhead.id ? { ...previous, savedImage: data } : previous);
      } catch {
        setDialogError("Unable to preview the saved image. Leave the file blank to keep it.");
      } finally { setBusy(false); }
    }
  };

  const chooseImage = (event) => {
    const file = event.target.files?.[0];
    setDialogError("");
    if (!file || !/\.png$/i.test(file.name) || file.size === 0 || file.size > maxImageBytes) {
      setForm((previous) => ({ ...previous, image: null }));
      if (file) setDialogError("Upload a PNG image up to 2 MiB.");
      event.target.value = "";
      return;
    }
    setForm((previous) => ({ ...previous, image: file }));
  };

  const save = async () => {
    if (busy || !form?.name.trim() || !form.bankAccountId || (!form.id && !form.image)) return;
    setBusy(true);
    setDialogError("");
    const input = new FormData();
    input.append("name", form.name.trim());
    input.append("assignments", JSON.stringify(form.assignments));
    input.append("siteDefault", form.siteDefault);
    input.append("bankAccountId", form.bankAccountId);
    if (form.image) input.append("image", form.image);
    try {
      await saveTaxInvoiceLetterhead(input, form.id);
      setForm(null);
      await load();
    } catch (error) {
      setDialogError(error.response?.data?.message || "Unable to save the tax invoice letterhead.");
    } finally {
      setBusy(false);
    }
  };

  const openPreview = async (letterhead) => {
    if (busy) return;
    setBusy(true);
    setListError("");
    try {
      const { data } = await getTaxInvoiceLetterheadImage(letterhead.id);
      setPreview({ name: letterhead.name, image: data });
    } catch {
      setListError("Unable to load the letterhead image.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy || !removing) return;
    setBusy(true);
    setDialogError("");
    try {
      await deleteTaxInvoiceLetterhead(removing.id);
      setRemoving(null);
      await load();
    } catch (error) {
      setDialogError(error.response?.data?.message || "Unable to remove the tax invoice letterhead.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="bg-light d-flex align-items-center justify-content-between p-2">
        <h5 className="mb-0">Tax Invoice Letterheads</h5>
        <Button color="primary" disabled={loading || busy || Boolean(listError && !letterheads.length)} onClick={() => openForm()}>
          Add Letterhead
        </Button>
      </div>
      {listError && (
        <Alert color="danger" className="m-3">
          {listError} <Button color="link" size="sm" onClick={load} disabled={loading || busy}>Retry</Button>
        </Alert>
      )}
      {loading && <div className="p-3" role="status"><Spinner size="sm" className="me-2" />Loading letterheads…</div>}
      <Table responsive striped hover className="mb-0">
        <thead>
          <tr><th>Name</th><th>Matter Assignments</th><th>Site Default</th><th>Bank Details</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {visible.map((letterhead) => {
            return (
              <tr key={letterhead.id}>
                <td>{letterhead.name}</td>
                <td>{letterhead.assignments?.length ? letterhead.assignments.map(describeAssignment).join("; ") : "No specific assignment"}</td>
                <td>{letterhead.siteDefault ? "Yes" : "No"}</td>
                <td>{banks.find((bank) => bank.id === letterhead.bankAccountId)?.bankAccountName || "Not configured"}</td>
                <td><div className="d-flex flex-wrap gap-2">
                  <Button size="sm" outline color="primary" disabled={busy || loading} onClick={() => openPreview(letterhead)}>Preview</Button>
                  <Button size="sm" outline color="primary" disabled={busy || loading} onClick={() => openForm(letterhead)}>Edit</Button>
                  <Button size="sm" outline color="danger" disabled={busy || loading} onClick={() => {
                    setDialogError("");
                    setRemoving(letterhead);
                  }}>Delete</Button>
                </div></td>
              </tr>
            );
          })}
          {!loading && !listError && !visible.length && (
            <tr><td colSpan={5} className="text-center text-muted py-4">No tax invoice letterheads configured.</td></tr>
          )}
        </tbody>
      </Table>
      {letterheads.length > 0 && (
        <CardBody>
          <Pagination
            pageNo={currentPage}
            pageSize={pageSize}
            totalRecords={letterheads.length}
            totalPages={totalPages}
            handlePreviousPage={() => setPageNo(currentPage - 1)}
            handleNextPage={() => setPageNo(currentPage + 1)}
            handleJumpToPage={(number) => setPageNo(number - 1)}
            changeNumberOfRows={(event) => {
              setPageSize(Number(event.target.value));
              setPageNo(0);
            }}
          />
        </CardBody>
      )}
      {form && (
        <Modal isOpen toggle={busy ? undefined : () => setForm(null)} backdrop="static" centered scrollable size="lg">
          <ModalHeader toggle={busy ? undefined : () => setForm(null)} className="bg-light p-3">
            {form.id ? "Edit Tax Invoice Letterhead" : "Add Tax Invoice Letterhead"}
          </ModalHeader>
          <ModalBody className="p-4">
            {dialogError && <Alert color="danger">{dialogError}</Alert>}
            <TextInputField
              name="invoiceLetterheadName" label="Letterhead Name" value={form.name} required
              maxLength={200} disabled={busy} onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <div className="mb-3">
              <label className="d-flex align-items-center gap-2">
                <Input type="checkbox" checked={form.siteDefault} disabled={busy}
                  onChange={event => setForm({ ...form, siteDefault: event.target.checked })} />
                Use as site default
              </label>
              <p className="form-text">Used when no matter type/subtype assignment matches. Only one active default is allowed per site.</p>
            </div>
            <fieldset disabled={busy}>
              <legend className="fs-6 fw-semibold">Matter Types and Subtypes</legend>
              <p className="form-text">Select all subtypes for a type, or choose individual subtypes. Specific subtype matches take priority. Without assignments or Site default, this profile will not be used.</p>
              <div className="border rounded p-3 overflow-auto" style={{ maxHeight: "320px" }}>
                {staleAssignments.length > 0 && (
                  <Alert color="warning" className="mb-3">
                    <div className="fw-semibold mb-1">Unavailable assignments</div>
                    <p className="small mb-2">
                      These saved assignments are no longer available or linked in the current matter catalogue. Untick them to remove before saving, or reload the application if the catalogue was just updated.
                    </p>
                    {staleAssignments.map((assignment) => (
                      <label
                        key={`${assignment.matterType}::${assignment.matterSubType}`}
                        className="d-flex align-items-center gap-2 mb-1"
                      >
                        <Input
                          type="checkbox"
                          checked
                          onChange={() => removeAssignment(assignment)}
                        />
                        <span>{describeAssignment(assignment)}</span>
                      </label>
                    ))}
                  </Alert>
                )}
                {matterTypes.map(type => (
                  <div key={type.value} className="mb-3">
                    <label className="d-flex align-items-center gap-2 fw-semibold">
                      <Input type="checkbox" checked={!!hasAssignment(type.value)}
                        onChange={() => toggleAssignment(type.value)} />
                      {type.display} — All subtypes
                    </label>
                    <div className="ms-4">
                      {(type.subType || []).map(subtype => (
                        <label key={subtype.value} className="d-flex align-items-center gap-2">
                          <Input type="checkbox" checked={!!hasAssignment(type.value) || !!hasAssignment(type.value, subtype.value)}
                            disabled={busy || !!hasAssignment(type.value)}
                            onChange={() => toggleAssignment(type.value, subtype.value)} />
                          {subtype.display}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                {!matterTypes.length && <p className="text-muted mb-0">Matter types are unavailable. Reload the application before assigning types.</p>}
              </div>
            </fieldset>
            <div className="border-top mt-4 pt-4">
              <h6>Logo</h6>
              <label className="form-label" htmlFor="invoice-letterhead-png">Letterhead Image (PNG)</label>
              <Input id="invoice-letterhead-png" type="file" accept="image/png,.png" onChange={chooseImage} disabled={busy} />
              <p className="form-text">Maximum 2 MiB. {form.id && "Leave blank to keep the current image."}</p>
              {previewUrl && <img src={previewUrl} alt="Letterhead preview" style={imageStyle} />}
            </div>
            <div className="border-top mt-4 pt-4">
              <TextInputField type="select" name="profileBank" label="Bank Details" value={form.bankAccountId}
                required disabled={busy}
                onChange={(event) => setForm({ ...form, bankAccountId: event.target.value })}
                optionArray={[{ label: "Select bank details", value: "" }, ...banks.map((bank) => ({
                  label: [bank.bankAccountName, bank.bankName, bank.accountNumber && `ending ${bank.accountNumber.slice(-4)}`].filter(Boolean).join(" · "), value: bank.id,
                }))]} />
              {!banks.length && <Alert color="warning">Add bank details in Admin → Site Info before saving an invoice profile.</Alert>}
            </div>
          </ModalBody>
          <ModalFooter>
            <Button color="light" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
            <Button color="primary" disabled={busy || !form.name.trim() || !form.bankAccountId || (!form.id && !form.image)} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </ModalFooter>
        </Modal>
      )}
      {preview && (
        <Modal isOpen toggle={() => setPreview(null)} centered>
          <ModalHeader toggle={() => setPreview(null)} className="bg-light p-3">{preview.name}</ModalHeader>
          <ModalBody className="p-4">{previewUrl && <img src={previewUrl} alt="Letterhead preview" style={imageStyle} />}</ModalBody>
        </Modal>
      )}
      {removing && (
        <Modal isOpen toggle={busy ? undefined : () => setRemoving(null)} backdrop="static" centered>
          <ModalHeader toggle={busy ? undefined : () => setRemoving(null)} className="bg-light p-3">Delete Tax Invoice Letterhead</ModalHeader>
          <ModalBody className="p-4">
            {dialogError && <Alert color="danger">{dialogError}</Alert>}
            Remove <strong>{removing.name}</strong> from future invoice generation?
          </ModalBody>
          <ModalFooter>
            <Button color="light" disabled={busy} onClick={() => setRemoving(null)}>Cancel</Button>
            <Button color="danger" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete"}</Button>
          </ModalFooter>
        </Modal>
      )}
    </Card>
  );
};

export default TaxInvoiceLetterheadsTab;
