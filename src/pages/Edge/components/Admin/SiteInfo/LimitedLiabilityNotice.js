import React, { useState } from "react";
import { Button, FormFeedback, Input, Label, Spinner } from "reactstrap";
import { toast } from "react-toastify";
import { updatePreferred } from "../../../apis";

const MAX_NOTICE_LENGTH = 4000;
const DEFAULT_LIMITED_LIABILITY_NOTICE =
  "Liability limited by a scheme approved under Professional Standards Legislation.\nLegal practitioners employed by $companyInfoDetails.companyName ABN: $invoiceBusinessDetails.abn are members of the scheme.";

/** The site API supplies the effective saved notice, including the default. */
const LimitedLiabilityNotice = ({ siteInfo, onSaved }) => {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const savedNotice = siteInfo.limitedLiabilityNotice;
  const ready = Boolean(siteInfo.siteId) && typeof savedNotice === "string";
  const notice = draft ?? savedNotice ?? "";
  const trimmedNotice = notice.trim();
  const invalid = ready && (!trimmedNotice || trimmedNotice.length > MAX_NOTICE_LENGTH);
  const canSave = ready && !saving && !invalid && trimmedNotice !== savedNotice;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const { data } = await updatePreferred({
        limitedLiabilityNotice: trimmedNotice,
      });
      if (data?.success) {
        onSaved(siteInfo.siteId, trimmedNotice);
        setDraft(null);
        toast.success("Limited liability notice saved.");
      } else {
        toast.error(data?.error?.message || "Unable to save limited liability notice.");
      }
    } catch (error) {
      console.error(error);
      toast.error(
        error?.response?.data?.error?.message ||
          error?.response?.data?.message ||
          "Unable to save limited liability notice. Please try again later.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-top">
      <div className="bg-light d-flex align-items-center justify-content-between p-2">
        <h5 className="mb-0">Limited Liability Notice</h5>
        <div className="d-flex gap-2">
          <Button
            type="button"
            color="light"
            size="sm"
            className="border"
            onClick={() => setDraft(DEFAULT_LIMITED_LIABILITY_NOTICE)}
            disabled={!ready || saving || notice === DEFAULT_LIMITED_LIABILITY_NOTICE}
          >
            Reset default
          </Button>
          <Button
            type="button"
            color="primary"
            size="sm"
            onClick={handleSave}
            disabled={!canSave}
          >
            {saving && <Spinner size="sm" className="me-1" aria-hidden="true" />}
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="p-3">
        <Label htmlFor="limitedLiabilityNotice">Notice text</Label>
        <Input
          id="limitedLiabilityNotice"
          type="textarea"
          name="limitedLiabilityNotice"
          rows={3}
          value={notice}
          maxLength={MAX_NOTICE_LENGTH}
          invalid={invalid}
          disabled={!ready || saving}
          aria-describedby="limitedLiabilityNoticeHelp"
          onChange={(event) => setDraft(event.target.value)}
        />
        {invalid && <FormFeedback>Enter a notice of up to 4,000 characters.</FormFeedback>}
        <p id="limitedLiabilityNoticeHelp" className="form-text mb-0">
          {ready ? (
            <>Appears under Terms &amp; Conditions on generated tax invoices. Use <code>$companyInfoDetails.companyName</code> and{" "}
              <code>$invoiceBusinessDetails.abn</code> to insert the current billing details.</>
          ) : "The notice setting is unavailable."}
        </p>
      </div>
    </div>
  );
};

export default LimitedLiabilityNotice;
