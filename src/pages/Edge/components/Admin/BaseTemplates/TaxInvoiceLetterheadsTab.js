import React, { useEffect, useState } from "react";
import {
  Alert, Button, Card, CardBody, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner, Table,
} from "reactstrap";
import {
  getBankAccountList, deleteTaxInvoiceLetterhead, getTaxInvoiceLetterheadImage, getTaxInvoiceLetterheads, saveTaxInvoiceLetterhead,
} from "pages/Edge/apis";
import { TextInputField } from "pages/Edge/components/InputField";
import Pagination from "../../Pagination";

const emptyForm = { name: "", matterType: "", matterSubType: "", bankAccountId: "", image: null };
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
  const subTypes = typeFor(form?.matterType)?.subType || [];

  const openForm = async (letterhead = emptyForm) => {
    setDialogError("");
    setForm({
      ...letterhead,
      matterType: letterhead.matterType || "",
      matterSubType: letterhead.matterSubType || "",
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
    input.append("matterType", form.matterType);
    input.append("matterSubType", form.matterSubType);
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
          <tr><th>Name</th><th>Matter Type</th><th>Matter Subtype</th><th>Bank Details</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {visible.map((letterhead) => {
            const type = typeFor(letterhead.matterType);
            return (
              <tr key={letterhead.id}>
                <td>{letterhead.name}</td>
                <td>{type?.display || letterhead.matterType || "Site default"}</td>
                <td>{type?.subType?.find((item) => item.value === letterhead.matterSubType)?.display || letterhead.matterSubType || "All"}</td>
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
        <Modal isOpen toggle={busy ? undefined : () => setForm(null)} backdrop="static" centered scrollable>
          <ModalHeader toggle={busy ? undefined : () => setForm(null)} className="bg-light p-3">
            {form.id ? "Edit Tax Invoice Letterhead" : "Add Tax Invoice Letterhead"}
          </ModalHeader>
          <ModalBody className="p-4">
            {dialogError && <Alert color="danger">{dialogError}</Alert>}
            <TextInputField
              name="invoiceLetterheadName" label="Letterhead Name" value={form.name} required
              maxLength={200} disabled={busy} onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <div className="row">
              <div className="col-md-6">
                <TextInputField
                  type="select" name="invoiceMatterType" label="Matter Type" value={form.matterType} disabled={busy}
                  onChange={(event) => setForm({ ...form, matterType: event.target.value, matterSubType: "" })}
                  optionArray={[{ label: "Site default", value: "" }, ...matterTypes.map((type) => ({ label: type.display, value: type.value }))]}
                />
              </div>
              <div className="col-md-6">
                <TextInputField
                  type="select" name="invoiceMatterSubType" label="Matter Subtype" value={form.matterSubType} disabled={busy || !subTypes.length}
                  onChange={(event) => setForm({ ...form, matterSubType: event.target.value })}
                  optionArray={[{ label: "All subtypes", value: "" }, ...subTypes.map((type) => ({ label: type.display, value: type.value }))]}
                />
              </div>
            </div>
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
