import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./style.css";
import { createPortal } from "react-dom";
import FolderItem from "./FolderItem";
import { matterTemplateFolderComparator } from "./folderSort";
import DocumentGenerationConfirmation from "../DocumentFolders/DocumentGenerationConfirmation";
import TemplateErrorModal from "../TemplateErrors/TemplateErrorModal";
import { templateErrorDetails } from "../TemplateErrors/templateErrors";
import closeIcon from "../../icons/fileDirectory/close.svg";
import searchFolder from "../../icons/fileDirectory/search-folder.svg";
import searchFile from "../../icons/fileDirectory/search-file.svg";
import Files from "./Files";
import FileItem from "./FileItem";
import resetIcon from "../../icons/fileDirectory/home.svg";
import { generatePrecedentDocumentsApi, getAllBaseTemplates, getPrecedents, userProfile } from "../../apis";
import { downloadPreparedDocuments } from "../../utils/batchDocumentDownload";
import LoadingPage from "./../../utils/LoadingPage";
import { readBlobErrorMessage } from "./../../utils/utilFunc";
import { toast } from "react-toastify";
import { TextInputField } from "../InputField";
import { convertTitleCase } from "./helperFunction";

const EMPTY_SELECTION_FILES = [];

// Same tree shape as the Matter Details browser. LETTER and NORMAL are both Precedents here.
const selectionTreeFor = (documents) => {
  const root = Object.create(null);
  documents.forEach((file) => {
    const paths = file.folderPaths?.length ? file.folderPaths : [["OTHER_TEMPLATES", "GENERAL"]];
    paths.forEach((path) => {
      let parent = root;
      path.forEach((folder) => {
        parent[folder] ||= Object.create(null);
        parent = parent[folder];
      });
      const type = file.kind === "FORM" ? "FORM" : "NORMAL";
      parent[type] ||= Object.create(null);
      parent[type][file.id] = { id: file.id, contentName: file.name, contentType: file.type, isFile: true, kind: file.kind };
    });
  });
  return root;
};

const FileDirectoryModal = ({
  modal,
  isOpen,
  onClose,
  setModal,
  matterData,
  selectionMode = false,
  selectionFiles = EMPTY_SELECTION_FILES,
  initialSelectedDocuments = EMPTY_SELECTION_FILES,
  maxSelections = 50,
  onSelectDocuments,
}) => {
  const [loading, setLoading] = useState(false);
  // Keep checked documents in the modal so folder navigation and search can share the selection.
  const [selectedDocuments, setSelectedDocuments] = useState(() => [...initialSelectedDocuments]);
  const selectionTree = useMemo(() => selectionTreeFor(selectionFiles), [selectionFiles]);
  const toggleDocument = (file) => {
    setSelectedDocuments((previous) => {
      const exists = previous.some((link) => link.documentId === file.id && link.kind === file.kind);
      if (exists) return previous.filter((link) => link.documentId !== file.id || link.kind !== file.kind);
      if (previous.length >= maxSelections) return previous;
      return [...previous, { kind: file.kind, documentId: file.id }];
    });
  };
  const selectionProps = { multiple: true, selectedDocuments, onToggleDocument: toggleDocument };
  const [templateErrors, setTemplateErrors] = useState([]);
  const [precedent, setPrecedent] = useState({});
  const [selected, setSelected] = useState("");
  const [files, setFiles] = useState([]);
  const [isFile, setIsFile] = useState(false);
  const [transformedData, setTransformedData] = useState([]);
  // Pin only the actual Matter Details root IDs. A nested folder named General
  // stays alphabetical, and the admin workflow document picker keeps its existing order.
  const compareFolders = useMemo(() => matterTemplateFolderComparator(
    !selectionMode && ["NORMAL", "LETTER", "FORM"].includes(modal?.type)
      ? transformedData.filter((item) => !item.isFile).map((item) => item.id)
      : [],
  ), [transformedData, selectionMode, modal?.type]);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchTermForMainContent, setSearchTermForMainContent] = useState("");
  const [templateList, setTemplateList] = useState([]);
  const [defaultTemplateList, setDefaultTemplateList] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedBaseTemplate, setSelectedBaseTemplate] = useState(null);
  const [reset, setReset] = useState(false);
  const [initLoad, setInitLoad] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState("");

  useEffect(() => {
    if (!selectionMode || !isOpen) return;
    const escape = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keyup", escape, true);
    return () => document.removeEventListener("keyup", escape, true);
  }, [selectionMode, isOpen, onClose]);

  const handleSelectForFolders = (folderId) => {
    setSelected(folderId);
    if (searchTermForMainContent) setSearchTermForMainContent("");
  };

  const handleReset = () => {
    setReset(true);
    setSelected("");
    setInitLoad(false);
    setSearchTerm("");
    setSearchTermForMainContent("");
  };

  const onClosehandler = () => {
    if (selectionMode) {
      onClose();
      return;
    }
    setSelectedDocuments([]);
    setTemplateErrors([]);
    setSelected("");
    setSelectedBaseTemplate(null);
    setDefaultTemplateList([]);
    setInitLoad(false);
    setFiles([]);
    onClose();
    setPrecedent({});
    setSearchTermForMainContent("");
    setModal({ name: "", type: "" });
    setSelectedFile(null);
    setSubmitted(false);
    setConfirmOpen(false);
    setConfirmError("");
  };

  // function to transform data from object to array
  function generateRecursiveArray(data, parentID = null) {
    const result = [];
    for (const key in data) {
      const uniqueID = parentID ? `${parentID}_${key}` : key;
      const isTypeExist = modal?.type === key ? key : "";
      const isFolderType = modal?.type === key;
      const item = { id: uniqueID, name: key, children: [], isTypeExist: isTypeExist, isFolderType: isFolderType };
      if (typeof data[key] === "object" && Object.keys(data[key])?.length > 0) {
        if (!isNaN(parseInt(Object.keys(data[key])[0]))) {
          // If the object has numeric keys, convert it to an array
          item.children = Object.keys(data[key])?.map((numKey) => {
            const obj = data[key][numKey];
            return { id: `${uniqueID}_${numKey}`, name: numKey, isTypeExist: isTypeExist, isFolderType: isFolderType, ...obj };
          });
        } else {
          // Otherwise, continue with the recursion
          item.children = generateRecursiveArray(data[key], uniqueID);
        }
      }
      result.push(item);
    }
    setReset(false);
    return result;
  }

  const handleSearchChange = (event) => {
    setSearchTerm(event.target.value);
  };

  const handleSearchChangeForMainContent = (event) => {
    setSearchTermForMainContent(event.target.value || "");
  };

  // Search function for left side search (to search through folders)
  const filterData = (items, term) => {
    const _items = items?.filter((item) => !item.isFile);
    let result = [];
    result = _items.filter((item) => {
      const formattedSearchTerm = term.toLowerCase();
      const formattedName = item?.name?.replace(/_/g, " ").toLowerCase();
      if (formattedName?.includes(formattedSearchTerm)) {
        return true;
      }
      if (item.children && item.children?.length > 0) {
        const filteredChildren = filterData(item.children, term);
        return filteredChildren?.length > 0;
      }
      return false;
    });

    return result;
  };

  const getAllFilesWithBreadcrumbs = (data, targetType, currentPath = []) => {
    let results = [];
    if (!data || typeof data !== "object") return results;

    if (data[targetType] && typeof data[targetType] === "object") {
      Object.values(data[targetType]).forEach((item) => {
        if (item && item.isFile) {
          const breadcrumb = currentPath.map(convertTitleCase).join(" / ");
          results.push({ ...item, breadcrumb });
        }
      });
    }

    Object.keys(data).forEach((key) => {
      if (["NORMAL", "FORM", "LETTER"].includes(key)) return;
      const child = data[key];
      if (child && typeof child === "object" && !Array.isArray(child)) {
        results = results.concat(getAllFilesWithBreadcrumbs(child, targetType, [...currentPath, key]));
      }
    });

    return results;
  };

  const filterFilesBySearchTerm = (filesList, term) => {
    return filesList?.filter((item) => {
      const formattedSearchTerm = term?.replace(/_/g, " ")?.toLowerCase();
      const formattedName = item.contentName?.replace(/_/g, " ")?.toLowerCase();
      const fileFormatType = item.contentType?.toLowerCase() || "";
      const fileFormatTypeWithDot = "." + fileFormatType;
      const fullName = formattedName + "." + fileFormatType;
      return (
        formattedName?.includes(formattedSearchTerm) ||
        fileFormatType?.includes(formattedSearchTerm) ||
        fileFormatTypeWithDot?.includes(formattedSearchTerm) ||
        fullName?.includes(formattedSearchTerm)
      );
    });
  };

  const findFilesByName = (data, name) => {
    const results = [];
    const search = (node) => {
      if (!node || typeof node !== "object") {
        return;
      }
      if (node?.[name] && typeof node[name] === "object") {
        Object.values(node[name]).forEach((item) => {
          if (!item) return;

          if (item.isFile === true) {
            results.push(item);
          } else {
            search(item);
          }
        });
      }
      Object.values(node).forEach((child) => {
        if (child && typeof child === "object" && !Array.isArray(child)) {
          search(child);
        }
      });
    };
    search(data);
    return results;
  };

  const updateInitialFiles = useCallback(() => {
    const filesWithIsFileTrue = findFilesByName(precedent, modal?.type);
    setFiles(
      selectionMode ? [...new Map(filesWithIsFileTrue.map((file) => [`${file.kind}:${file.id}`, file])).values()] : filesWithIsFileTrue,
    );
    setIsFile(true);
  }, [modal?.type, precedent, selectionMode]);

  const filteredData = filterData(transformedData, searchTerm);

  useEffect(() => {
    if (isOpen && !selectionMode) {
      setInitLoad(true);
      initFunc();
    }
  }, [isOpen, selectionMode]);

  const initFunc = async () => {
    try {
      const userResp = await userProfile();
      window.localStorage.setItem("userDetails", JSON.stringify(userResp.data));
      const userDefaultTemplateId = userResp.data?.defaultTemplateId || null;
      fetchTemplate(userDefaultTemplateId);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchTemplate = async (userDefaultTemplateId = null) => {
    try {
      const { data } = await getAllBaseTemplates();
      if (data.success) {
        const matterSubType = matterData?.subType;
        const allTemplates = data.data.templateList;

        const specific = matterSubType
          ? allTemplates.filter((d) => {
              const subTypes = Array.isArray(d.subTypes) ? d.subTypes : [];
              return subTypes.includes(matterSubType);
            })
          : [];

        const defaults = allTemplates.filter((d) => {
          const subTypes = Array.isArray(d.subTypes) ? d.subTypes : [];
          return subTypes.length === 0;
        });

        const arr = [];
        specific.forEach((d) => arr.push({ display: d.name, value: d.id }));
        if (defaults.length > 0) {
          arr.push({ display: "Defaults", value: "__separator__", disabled: true });
          defaults.forEach((d) => arr.push({ display: d.name, value: d.id }));
        }

        setTemplateList(arr);

        if (specific.length > 0) {
          setSelectedBaseTemplate(specific[0].id);
        }
      } else {
        toast.error("Something went wrong in fetching templates.");
      }
    } catch (error) {
      console.error(error);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      let arr = [];
      arr.push(modal?.type);
      let params = ["NORMAL", "LETTER", "FORM"].includes(modal?.type) ? arr : [];
      const { data } = await getPrecedents(params);
      if (data.success) {
        let d = data?.data?.contentRoot;
        let recursiveArray = generateRecursiveArray(d);
        setTransformedData(recursiveArray);
        setPrecedent(d);
        updateInitialFiles();
      } else {
        toast.error("Something went wrong, please try later.");
      }
      setLoading(false);
    } catch (error) {
      toast.error("Something went wrong, please check console.");
      setLoading(false);
    }
  };

  useEffect(() => {
    const hasFiles = !!files.find((item) => item?.isFile);
    if (!isFile && hasFiles && !searchTermForMainContent) setIsFile(hasFiles);
  }, [files, searchTermForMainContent]);

  // Workflow configuration supplies its own library. Matter generation loads the library for the active document type.
  useEffect(() => {
    if (selectionMode) {
      setTransformedData(generateRecursiveArray(selectionTree));
      setPrecedent(selectionTree);
      setLoading(false);
    } else if (modal?.type) fetchData();
  }, [reset, modal?.type, selectionMode, selectionTree]);

  // useEffect to show all the files in right side initially
  useEffect(() => {
    updateInitialFiles();
  }, [modal?.type, updateInitialFiles, reset]);

  // Search across all folders as soon as the filename search has text.
  const isGlobalSearch = searchTermForMainContent.trim().length >= 1;

  const globalSearchResults = useMemo(() => {
    if (!isGlobalSearch || !precedent) return [];
    const allFiles = getAllFilesWithBreadcrumbs(precedent, modal?.type);
    return filterFilesBySearchTerm(allFiles, searchTermForMainContent);
  }, [isGlobalSearch, precedent, modal?.type, searchTermForMainContent]);

  const allFilesById = useMemo(() => {
    if (selectionMode || !precedent || !modal?.type) return new Map();
    const list = getAllFilesWithBreadcrumbs(precedent, modal.type);
    return new Map(list.map((item) => [item.id, item]));
  }, [selectionMode, precedent, modal?.type]);

  const selectedFilesForConfirm = useMemo(
    () =>
      selectedDocuments.map((doc) => {
        const file = allFilesById.get(doc.documentId);
        const ext = file?.contentType ? `.${file.contentType}` : "";
        const raw = (file?.contentName || "").trim();
        const displayName = raw ? (raw.toLowerCase().endsWith(ext.toLowerCase()) ? raw : `${raw}${ext}`) : `Document #${doc.documentId}`;
        return {
          id: doc.documentId,
          name: displayName,
          rawName: raw.toLowerCase(),
          breadcrumb: file?.breadcrumb || "",
        };
      }),
    [selectedDocuments, allFilesById],
  );

  const duplicateConfirmNames = useMemo(() => {
    const counts = new Map();
    selectedFilesForConfirm.forEach((item) => {
      if (!item.rawName) return;
      counts.set(item.rawName, (counts.get(item.rawName) || 0) + 1);
    });
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name));
  }, [selectedFilesForConfirm]);

  const openConfirmModal = () => {
    if (loading || selectionMode) return;
    setSubmitted(true);
    setConfirmError("");
    const isForm = modal?.type === "FORM";
    if (!isForm && !selectedBaseTemplate) {
      toast.error("No base template found.");
      return;
    }
    if (!selectedDocuments.length) {
      toast.warning("Please select at least one document.");
      return;
    }
    setConfirmOpen(true);
  };

  const generatePrecedent = async () => {
    if (loading) return;
    setLoading(true);
    setSubmitted(true);
    setConfirmError("");
    const isForm = modal?.type === "FORM";
    if (!isForm && !selectedBaseTemplate) {
      setLoading(false);
      toast.error("No base template found.");
      return;
    }
    if (!selectedDocuments.length) {
      toast.warning("Please select at least one document.");
      setLoading(false);
      return;
    }
    try {
      // All selected Precedents use the same letterhead. Forms keep their own headers and footers.
      const { data } = await generatePrecedentDocumentsApi({
        matterId: matterData?.id,
        basePrecedentId: isForm ? null : Number(selectedBaseTemplate),
        isForm,
        documentIds: selectedDocuments.map((doc) => doc.documentId),
      });
      // Decode the prepared batch before starting separate browser downloads.
      downloadPreparedDocuments(data?.documents);
      toast.success(
        selectedDocuments.length === 1
          ? "File downloaded successfully."
          : `${selectedDocuments.length} documents downloaded.`,
      );
      setConfirmOpen(false);
      onClosehandler();
      setLoading(false);
      setSubmitted(false);
    } catch (error) {
      console.error("error", error);
      // Show merge-field validation details in the modal and report other failures in a toast.
      const details = await templateErrorDetails(error);
      if (details) setTemplateErrors([details]);
      else {
        const message =
          error?.response?.data?.message ||
          error?.response?.data?.error?.message ||
          (await readBlobErrorMessage(error));
        const finalMessage = message || "An error occurred. Unable to download selected documents.";
        setConfirmError(finalMessage);
        toast.error(finalMessage);
      }
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const content = (
    <div
      role={selectionMode ? "dialog" : undefined}
      aria-modal={selectionMode ? "true" : undefined}
      aria-label={selectionMode ? "Select workflow Precedents and Forms" : undefined}
      className={`file_directory_modal ${modal.type === "FORM" ? "form-modal" : ""}`}
    >
      <TemplateErrorModal errors={templateErrors} onClose={() => setTemplateErrors([])} />
      {loading ? (
        <LoadingPage />
      ) : (
        <div className="file_directory_modal-content">
          <div className="file_directory_modal-header">
            <p>
              <img
                src={resetIcon}
                alt="reset"
                className="file_directory_home_icon"
                onClick={handleReset}
                title="Reset to root folder"
                style={{ cursor: "pointer", width: "18px", height: "18px" }}
              />
              {modal.name}
            </p>
            <div className="file_directory_header_search-box">
              <img src={searchFile} alt="search" />
              <input
                className="file_directory_header_search-bar"
                type="text"
                placeholder="Search in Main Content"
                value={searchTermForMainContent}
                onChange={handleSearchChangeForMainContent}
              />
            </div>
            <button type="button" className="btn-close" aria-label="Close" autoFocus={selectionMode} onClick={onClosehandler}></button>
          </div>
          {selectionMode && (
            <div className="d-flex align-items-center gap-2 flex-wrap px-3 pt-3">
              <button
                type="button"
                className={`btn btn-sm ${modal.type === "NORMAL" ? "btn-primary" : "btn-outline-primary"}`}
                onClick={() => {
                  setSelected("");
                  setSearchTermForMainContent("");
                  setModal({ name: "Select Precedents", type: "NORMAL" });
                }}
              >
                Precedents
              </button>
              <button
                type="button"
                className={`btn btn-sm ${modal.type === "FORM" ? "btn-primary" : "btn-outline-primary"}`}
                onClick={() => {
                  setSelected("");
                  setSearchTermForMainContent("");
                  setModal({ name: "Select Forms", type: "FORM" });
                }}
              >
                Forms
              </button>
              <span className="small text-muted">
                Selected {selectedDocuments.length} / {maxSelections}. Arrange the order in task settings after selecting.
              </span>
              {selectedDocuments.length >= maxSelections && (
                <span className="small text-warning" role="status">
                  Selection limit reached.
                </span>
              )}
            </div>
          )}
          <div className="file_directory_modal-file-folder-content">
            {!selectionMode && modal.type === "NORMAL" && (
              <div className="col-md-4 mt-3">
                <TextInputField
                  type="select"
                  name="defaultTemplateId"
                  label="Default Letter Head"
                  placeholder="Default Letter Head"
                  value={selectedBaseTemplate}
                  selected={selectedBaseTemplate}
                  optionArray={[
                    { label: "Select", value: "", disabled: true, selected: !selectedBaseTemplate },
                    ...templateList.map((d) => ({ label: d.display, value: d.value })),
                    ...(defaultTemplateList.length > 0
                      ? [
                          { label: "── Defaults ──", value: "__separator__", disabled: true },
                          ...defaultTemplateList.map((d) => ({ label: d.display, value: d.value })),
                        ]
                      : []),
                  ]}
                  onChange={({ target }) => {
                    setSubmitted(false);
                    setSelectedBaseTemplate(target.value);
                  }}
                  required={true}
                  invalid={submitted}
                  invalidMessage="Please select a valid Default Letter Head"
                />
              </div>
            )}

            {!selectionMode && (
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 px-1">
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <span className="small text-muted" role="status">
                    Selected {selectedDocuments.length} / {maxSelections}
                  </span>
                  {selectedDocuments.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => setSelectedDocuments([])}
                      disabled={loading}
                    >
                      Clear selection
                    </button>
                  )}
                  {selectedDocuments.length >= maxSelections && (
                    <span className="small text-warning" role="status">
                      Selection limit reached.
                    </span>
                  )}
                </div>
                <span className="small text-muted">
                  Allow multiple downloads in your browser if prompted.
                </span>
              </div>
            )}

            <div className="file_directory_modal-flex">
              <div className="file_directory_sidebar">
                <div className="file_directory_search-box">
                  <img src={searchFolder} alt="folder search" />
                  <input
                    className="file_directory_search-bar"
                    type="text"
                    placeholder="Search for folder"
                    value={searchTerm}
                    onChange={handleSearchChange}
                  />
                </div>
                <div className="file_directory_folder-directory">
                  {!reset &&
                    [...(filteredData || [])].sort(compareFolders).map((folder) => (
                      <FolderItem
                        key={folder.id}
                        isOpen={isOpen}
                        type={modal.type}
                        folder={folder}
                        selected={selected}
                        setSelected={handleSelectForFolders}
                        setIsFile={setIsFile}
                        setFiles={setFiles}
                        matterData={matterData}
                        initLoad={initLoad}
                        setInitLoad={setInitLoad}
                      />
                    ))}
                </div>
              </div>
              <div className="file_directory_main-content">
                <div className="file_directory_search-box">
                  <img src={searchFile} alt="file search" />
                  <input
                    className="file_directory_search-bar"
                    type="text"
                    placeholder="Search in Main Content"
                    value={searchTermForMainContent}
                    onChange={handleSearchChangeForMainContent}
                  />
                </div>
                <div className="file_directory_folder-directory">
                  {isGlobalSearch ? (
                    <Files {...selectionProps} files={globalSearchResults} selectedFile={selectedFile} setSelectedFile={setSelectedFile} />
                  ) : (
                    <>
                      {!isFile &&
                        selected &&
                        files?.length > 0 &&
                        [...files].sort(compareFolders).map((folder) => (
                          <FileItem
                            key={folder.id}
                            type={modal.type}
                            folder={folder}
                            selected={selected}
                            setSelected={handleSelectForFolders}
                            setIsFile={setIsFile}
                            setFiles={setFiles}
                          />
                        ))}

                      {isFile && <Files {...selectionProps} files={files} selectedFile={selectedFile} setSelectedFile={setSelectedFile} />}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="file_directory_modal-btns">
            <button type="button" className="btn btn-light px-4" onClick={onClosehandler}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary px-4"
              disabled={loading || (selectionMode ? false : !selectedDocuments.length)}
              onClick={selectionMode ? () => onSelectDocuments([...selectedDocuments]) : openConfirmModal}
            >
              {selectionMode
                ? `Use selected documents (${selectedDocuments.length})`
                : loading
                  ? "Preparing documents…"
                  : `Generate Documents (${selectedDocuments.length})`}
            </button>
          </div>
        </div>
      )}

      {!selectionMode && (
        <DocumentGenerationConfirmation
          isOpen={confirmOpen}
          onBack={() => setConfirmOpen(false)}
          onConfirm={generatePrecedent}
          busy={loading}
          error={confirmError}
          matterNumber={matterData?.matterNumber || matterData?.id}
          documents={selectedFilesForConfirm.map((item) => ({
            id: item.id,
            name: item.name,
            path: duplicateConfirmNames.has(item.rawName) ? item.breadcrumb : "",
          }))}
        />
      )}
    </div>
  );
  return selectionMode ? createPortal(content, document.body) : content;
};

export default FileDirectoryModal;
