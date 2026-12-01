import React, { useState, useEffect } from "react";
import { deleteCheckList, getCheckList, getTaskList } from "../../../apis";
import LoadingPage from "../../../utils/LoadingPage";
import AddCheckList from "./AddCheckList";
import "../../../stylesheets/CheckList.css";
import "../../../stylesheets/CheckListTab.css";
import EditCheckList from "./EditCheckList";
import SyncChangesModal from "./SyncChangesModal";
import { AlertPopup } from "../../customComponents/CustomComponents";
import { toast } from "react-toastify";
import { Card, CardBody, CardHeader, Container, Button, Table, Input, Modal, ModalBody, ModalFooter, ModalHeader, Spinner } from "reactstrap";
import BreadCrumb from "../../../../../Components/Common/BreadCrumb";

const ListPage = () => {
  document.title = "Check List | Veeto";
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [deleteAlert, setDeleteAlert] = useState(false);
  const [task, setTask] = useState([]);
  const [checkList, setCheckList] = useState([]);
  const [taskGroups, setTaskGroups] = useState([]);
  const [associationTemplate, setAssociationTemplate] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const [selectedList, setSelectedList] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchAllTask = async () => {
    try {
      setLoading(true);
      const { data } = await getTaskList();
      if (data.success) {
        return data.data.taskList;
      } else {
        toast.error("Something went wrong please try later.");
        return false;
      }
    } catch (error) {
      setLoading(false);
      toast.error("Something went wrong please try later.");
      console.error(error);
    }
  };

  const openAddForm = async () => {
    if (task?.length <= 0) {
      let list = await fetchAllTask();

      if (list && list?.length > 0) {
        setTask(list);
        setAdd(true);
      }
      setLoading(false);
    } else {
      setAdd(true);
    }
  };

  const openEditForm = async () => {
    if (editLoading) return;
    setEdit(true);
    setEditLoading(true);
    try {
      if (task?.length <= 0) {
        const list = await fetchAllTask();
        if (!Array.isArray(list)) {
          setEdit(false);
          return;
        }
        setTask(list);
      }
    } finally {
      setEditLoading(false);
      setLoading(false);
    }
  };

  const fetchList = async () => {
    setListLoading(true);
    try {
      const { data } = await getCheckList();
      if (data.success) {
        setCheckList(data.data?.templateList || []);
        setTaskGroups(data.data?.taskGroupList || []);
      } else {
        toast.error("Something went wrong, please try later.");
      }
    } catch (error) {
      console.error(error);
      toast.error("Something went wrong, please try later.");
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    fetchList();
  }, []);

  const handleClickRow = (id) => {
    setLoading(true);
    setSelectedList([id]);
    let data = checkList.filter((a) => a.id === id);
    setSelectedTemplate(data[0]);
    openEditForm();
  };

  const handleEdit = () => {
    if (selectedTemplate) {
      openEditForm();
    } else {
      toast.warning("Please select one task");
    }
  };

  const handleSyncChanges = () => {
    if (selectedTemplate) {
      setSyncOpen(true);
    } else {
      toast.warning("Please select one checklist to sync");
    }
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const newSelectedId = [];
      checkList.forEach((a) => {
        newSelectedId.push(a.id);
      });
      setSelectedTemplate(null);
      setSelectedList(newSelectedId);
    } else {
      setSelectedList([]);
      setSelectedTemplate(null);
    }
  };

  const handleSelect = (id) => {
    const selectedIndex = selectedList.indexOf(id);
    let newSelectedId = [];
    if (selectedIndex === -1) {
      newSelectedId = newSelectedId.concat(selectedList, id);
    } else if (selectedIndex === 0) {
      newSelectedId = newSelectedId.concat(selectedList.slice(1));
    } else if (selectedIndex === selectedList?.length - 1) {
      newSelectedId = newSelectedId.concat(selectedList.slice(0, -1));
    } else {
      newSelectedId = newSelectedId.concat(selectedList.slice(0, selectedIndex), selectedList.slice(selectedIndex + 1));
    }
    if (newSelectedId?.length === 1) {
      let data = checkList.filter((a) => a.id === newSelectedId[0]);
      if (data && data?.length > 0) {
        setSelectedTemplate(data[0]);
      }
    } else {
      setSelectedTemplate(null);
    }
    setSelectedList(newSelectedId);
  };

  const isSelected = (id) => selectedList.indexOf(id) !== -1;

  const handleDelete = async () => {
    setLoading(true);
    const ids = selectedList.join(",");
    try {
      const { data } = await deleteCheckList(ids);
      if (data.success) {
        await fetchList();
        setTimeout(() => {
          setSelectedList([]);
        }, 10);
      } else {
        let msg = data?.error?.message ? data.error.message : "Something went wrong please try later.";
        toast.error(msg);
      }
      setLoading(false);
    } catch (error) {
      console.error(error);
      setLoading(false);
    }
  };

  const handleCheckDelete = () => {
    if (selectedList && selectedList?.length > 0) {
      setDeleteAlert(true);
    } else {
      toast.warning("Please select atleast one record.");
    }
  };

  return (
    <div className="page-content">
      <Container fluid>
        <BreadCrumb title="Check List" pageTitle="Check List" />
        <Card>
          <CardHeader>
            <div className="d-flex align-items-center justify-content-between mx-2">
              <h5 className="card-title mb-3 mb-md-0 flex-grow-1">Check List</h5>
              <div className="d-flex align-items-center">
                <Button className="d-flex mx-1" disabled={listLoading || loading} onClick={openAddForm} color="success">
                  <span className="plusdiv">+</span> Add
                </Button>
                <Button className="d-flex mx-1" disabled={listLoading || loading} onClick={handleEdit} color="warning">
                  Edit
                </Button>
                <Button
                  className="d-flex mx-1"
                  disabled={listLoading || loading}
                  onClick={handleSyncChanges}
                  color="info"
                  title="Push this checklist's tasks out to the matters using it"
                >
                  Sync Changes
                </Button>
                <Button className="d-flex mx-1" disabled={listLoading || loading} onClick={handleCheckDelete} color="danger">
                  <span className="plusdiv">-</span> Delete
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <Table responsive={true} striped={true} hover={true}>
              <thead className="mb-2 bg-light">
                <tr>
                  <th style={{ width: "44px" }}>
                    <Input
                      type="checkbox"
                      checked={checkList?.length > 0 && selectedList?.length === checkList?.length}
                      disabled={listLoading || loading}
                      onChange={handleSelectAll}
                    />
                  </th>
                  <th>
                    <p className="mb-0">Checklist Title</p>
                  </th>
                  <th className="text-nowrap text-center px-3" style={{ width: "1%" }}>
                    <p className="mb-0">Groups</p>
                  </th>
                  <th className="text-nowrap text-center px-3" style={{ width: "1%" }}>
                    <p className="mb-0">Tasks</p>
                  </th>
                  <th className="text-nowrap text-center px-3" style={{ width: "1%" }}>
                    <p className="mb-0">Associated Matter Types/Subtypes</p>
                  </th>
                </tr>
              </thead>
              <tbody aria-busy={listLoading}>
                {listLoading ? (
                  <tr>
                    <td colSpan={5} className="text-center py-4">
                      <div className="d-flex align-items-center justify-content-center gap-2" role="status" aria-live="polite">
                        <Spinner size="sm" color="primary" aria-hidden="true" />
                        <span>Loading checklists…</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  checkList?.map((template) => {
                    const groupCount = template.groupCount ?? 0;
                    const taskCount = template.taskCount ?? (template.templateTaskList?.length || 0);
                    const associationCount = template.associationCount ?? (template.associations?.length || 0);
                    return (
                      <tr
                        key={template.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClickRow(template.id);
                        }}
                        className="pe-cursor"
                      >
                        <td>
                          <Input
                            type="checkbox"
                            checked={isSelected(template.id)}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => handleSelect(template.id)}
                          />
                        </td>
                        <td>
                          <p className="mb-0 fw-medium">{template.name}</p>
                          {template.description?.trim() && (
                            <p className="mb-0 text-muted fs-12 text-truncate" style={{ maxWidth: "420px" }}>
                              {template.description.trim()}
                            </p>
                          )}
                        </td>
                        <td className="text-center">{groupCount}</td>
                        <td className="text-center">{taskCount}</td>
                        <td className="text-center">
                          <Button
                            type="button"
                            color="link"
                            size="sm"
                            className="p-0 text-decoration-none fw-medium"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAssociationTemplate(template);
                            }}
                            aria-label={`View ${associationCount} associated matter types or subtypes for ${template.name}`}
                          >
                            {associationCount}
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </Table>
          </CardBody>
          {add && (
            <Modal
              isOpen={add}
              toggle={() => setAdd(false)}
              backdrop="static"
              scrollable={true}
              size="lg"
              centered
              className="workflow-add-checklist-modal"
            >
              <ModalHeader toggle={() => setAdd(false)}>
                Add New Check List
              </ModalHeader>
              <ModalBody>
                <AddCheckList data={task} close={() => setAdd(false)} refresh={fetchList} />
              </ModalBody>
            </Modal>
          )}
          {edit && (
            <Modal
              isOpen={edit}
              toggle={() => {
                if (!editLoading) return;
                setEdit(false);
                setSelectedTemplate(null);
                setSelectedList([]);
              }}
              backdrop="static"
              keyboard={false}
              size="xl"
              className="workflow-edit-checklist-modal"
            >
              {editLoading ? (
                <>
                  <ModalHeader
                    toggle={() => {
                      setEdit(false);
                      setSelectedTemplate(null);
                      setSelectedList([]);
                    }}
                    className="bg-light p-3"
                  >
                    Edit Check List
                  </ModalHeader>
                  <ModalBody>
                    <div className="d-flex align-items-center justify-content-center gap-2 py-5" role="status" aria-live="polite">
                      <Spinner color="primary" size="sm" aria-hidden="true" />
                      <span>Loading checklist…</span>
                    </div>
                  </ModalBody>
                </>
              ) : (
                <EditCheckList
                  data={{ data: selectedTemplate, task: task }}
                  taskGroups={taskGroups}
                  onTaskGroupsRefresh={setTaskGroups}
                  close={() => {
                    setEdit(false);
                    setSelectedTemplate(null);
                    setSelectedList([]);
                  }}
                  refresh={fetchList}
                />
              )}
            </Modal>
          )}
          {associationTemplate && (
            <Modal
              isOpen={!!associationTemplate}
              toggle={() => setAssociationTemplate(null)}
              centered
              size="md"
              className="workflow-sync-modal"
            >
              <ModalHeader toggle={() => setAssociationTemplate(null)}>
                Associated Matter Types &amp; Subtypes
              </ModalHeader>
              <ModalBody>
                <p className="fw-medium mb-2">{associationTemplate.name}</p>
                {associationTemplate.associations?.length > 0 ? (
                  <ul className="list-group list-group-flush border rounded">
                    {associationTemplate.associations.map((assoc, index) => (
                      <li
                        key={`${assoc.matterTypeId ?? index}-${assoc.type}-${assoc.subType}`}
                        className="list-group-item d-flex align-items-center justify-content-between gap-2 fs-13"
                      >
                        <span className="fw-medium">{assoc.typeDisplay || assoc.type}</span>
                        <span className="text-muted">{assoc.subTypeDisplay || assoc.subType}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted mb-0 fs-13">
                    No matter types or subtypes are linked to this checklist yet.
                  </p>
                )}
              </ModalBody>
              <ModalFooter>
                <Button color="light" onClick={() => setAssociationTemplate(null)}>
                  Close
                </Button>
              </ModalFooter>
            </Modal>
          )}
          {deleteAlert && (
            <Modal
              isOpen={deleteAlert}
              toggle={() => setDeleteAlert(false)}
              backdrop="static"
              scrollable={true}
              size="md"
              centered
              className="workflow-delete-checklist-modal"
            >
              <ModalHeader toggle={() => setDeleteAlert(false)}>
                Confirm Your Action
              </ModalHeader>
              <ModalBody>
                <AlertPopup
                  message="Are you sure you want to delete the record?"
                  heading="Confirm Your Action"
                  closeForm={() => setDeleteAlert(false)}
                  btn1={"No"}
                  btn2="Yes"
                  handleFunc={handleDelete}
                />
              </ModalBody>
            </Modal>
          )}
          <SyncChangesModal isOpen={syncOpen} close={() => setSyncOpen(false)} template={selectedTemplate} />

          {loading && <LoadingPage />}
        </Card>
      </Container>
    </div>
  );
};

export default ListPage;
