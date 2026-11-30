import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Dropdown, DropdownItem, DropdownMenu, DropdownToggle, Form, Input, Spinner } from "reactstrap";
import { v1 as uuidv1 } from "uuid";
import { siteChange } from "../pages/Edge/apis";
import { removeAllStorage } from "../pages/Edge/utils/utilFunc";

//import images
import logoSm from "../assets/images/logo-sm.png";
import logoDark from "../assets/images/logo-dark.png";
import logoLight from "../assets/images/logo-light.png";

//import Components
import SearchOption from "../Components/Common/SearchOption";
import LanguageDropdown from "../Components/Common/LanguageDropdown";

import FullScreenDropdown from "../Components/Common/FullScreenDropdown";
import NotificationDropdown from "../Components/Common/NotificationDropdown";
import ProfileDropdown from "../Components/Common/ProfileDropdown";
import LightDark from "../Components/Common/LightDark";

import { changeSidebarVisibility } from "../slices/thunks";
import { useSelector, useDispatch } from "react-redux";
import { createSelector } from "reselect";

const Header = ({ onChangeLayoutMode, layoutModeType, headerClass }) => {
  const dispatch = useDispatch();

  // simple selector for a single primitive value — no need for createSelector
  const selectSidebarVisibility = (state) => state.Layout.sidebarVisibilitytype;
  const sidebarVisibilitytype = useSelector(selectSidebarVisibility);

  const [search, setSearch] = useState(false);
  const [siteList, setSiteList] = useState([]);
  const [selectedSiteId, setSelectedSiteId] = useState("");
  const [siteDropdownOpen, setSiteDropdownOpen] = useState(false);
  const [switchingSite, setSwitchingSite] = useState(false);

  const updateActiveSiteDisplay = () => {
    try {
      const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
      const companyInfo = JSON.parse(localStorage.getItem("companyInfo") || "{}");

      const currentSiteId = userDetails.siteId;
      const rawSiteList = userDetails.siteInfoList || companyInfo.siteInfoList || [];

      const normalizedSiteList = rawSiteList.map((site) => ({
        siteId: site.siteId !== undefined ? site.siteId : site.id,
        siteName: site.siteName || site.name || "",
      }));

      setSiteList(normalizedSiteList);

      if (currentSiteId) {
        setSelectedSiteId(String(currentSiteId));
      } else if (normalizedSiteList.length > 0) {
        setSelectedSiteId(String(normalizedSiteList[0].siteId));
      }
    } catch (err) {
      console.error("Error reading active site info:", err);
    }
  };

  const handleHeaderSiteSelect = async (targetSite) => {
    if (!targetSite || switchingSite) return;
    if (String(targetSite.siteId) === String(selectedSiteId)) {
      setSiteDropdownOpen(false);
      return;
    }

    setSwitchingSite(true);
    try {
      await siteChange({
        requestId: uuidv1(),
        data: {
          siteId: targetSite.siteId,
          siteName: targetSite.siteName,
        },
      });
      removeAllStorage();
      window.location.href = "/home/matters";
    } catch (error) {
      console.error("Error changing site:", error);
      setSwitchingSite(false);
    }
  };

  useEffect(() => {
    updateActiveSiteDisplay();

    const handleSiteChange = () => {
      updateActiveSiteDisplay();
    };

    window.addEventListener("siteChanged", handleSiteChange);
    window.addEventListener("storage", handleSiteChange);

    return () => {
      window.removeEventListener("siteChanged", handleSiteChange);
      window.removeEventListener("storage", handleSiteChange);
    };
  }, []);

  const toogleSearch = () => {
    setSearch(!search);
  };

  const toogleMenuBtn = () => {
    var windowSize = document.documentElement.clientWidth;
    dispatch(changeSidebarVisibility("show"));

    if (windowSize > 767)
      document.querySelector(".hamburger-icon").classList.toggle("open");

    //For collapse horizontal menu
    if (document.documentElement.getAttribute("data-layout") === "horizontal") {
      document.body.classList.contains("menu")
        ? document.body.classList.remove("menu")
        : document.body.classList.add("menu");
    }

    //For collapse vertical and semibox menu
    if (
      sidebarVisibilitytype === "show" &&
      (document.documentElement.getAttribute("data-layout") === "vertical" ||
        document.documentElement.getAttribute("data-layout") === "semibox")
    ) {
      if (windowSize < 1025 && windowSize > 767) {
        document.body.classList.remove("vertical-sidebar-enable");
        document.documentElement.getAttribute("data-sidebar-size") === "sm"
          ? document.documentElement.setAttribute("data-sidebar-size", "")
          : document.documentElement.setAttribute("data-sidebar-size", "sm");
      } else if (windowSize > 1025) {
        document.body.classList.remove("vertical-sidebar-enable");
        document.documentElement.getAttribute("data-sidebar-size") === "lg"
          ? document.documentElement.setAttribute("data-sidebar-size", "sm")
          : document.documentElement.setAttribute("data-sidebar-size", "lg");
      } else if (windowSize <= 767) {
        document.body.classList.add("vertical-sidebar-enable");
        document.documentElement.setAttribute("data-sidebar-size", "lg");
      }
    }

    //Two column menu
    if (document.documentElement.getAttribute("data-layout") === "twocolumn") {
      document.body.classList.contains("twocolumn-panel")
        ? document.body.classList.remove("twocolumn-panel")
        : document.body.classList.add("twocolumn-panel");
    }
  };

  return (
    <React.Fragment>
      <header id="page-topbar" className={headerClass}>
        <div className="layout-width">
          <div className="navbar-header">
            <div className="d-flex">
              <div className="navbar-brand-box horizontal-logo">
                <Link to="/" className="logo logo-dark">
                  <span className="logo-sm">
                    <img src={logoSm} alt="" height="22" />
                  </span>
                  <span className="logo-lg">
                    <img src={logoDark} alt="" height="28" />
                  </span>
                </Link>

                <Link to="/" className="logo logo-light">
                  <span className="logo-sm">
                    <img src={logoSm} alt="" height="22" />
                  </span>
                  <span className="logo-lg">
                    <img src={logoLight} alt="" height="28" />
                  </span>
                </Link>
              </div>

              <button
                onClick={toogleMenuBtn}
                type="button"
                className="btn btn-sm px-3 fs-16 header-item vertical-menu-btn topnav-hamburger"
                id="topnav-hamburger-icon"
              >
                <span className="hamburger-icon">
                  <span></span>
                  <span></span>
                  <span></span>
                </span>
              </button>

              <SearchOption />
            </div>

            <div className="d-flex align-items-center">
              <Dropdown
                isOpen={search}
                toggle={toogleSearch}
                className="d-md-none topbar-head-dropdown header-item"
              >
                <DropdownToggle
                  type="button"
                  tag="button"
                  className="btn btn-icon btn-topbar btn-ghost-secondary rounded-circle"
                >
                  <i className="bx bx-search fs-22"></i>
                </DropdownToggle>
                <DropdownMenu className="dropdown-menu-lg dropdown-menu-end p-0">
                  <Form className="p-3">
                    <div className="form-group m-0">
                      <div className="input-group">
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Search ..."
                          aria-label="Recipient's username"
                        />
                        <button className="btn btn-primary" type="submit">
                          <i className="mdi mdi-magnify"></i>
                        </button>
                      </div>
                    </div>
                  </Form>
                </DropdownMenu>
              </Dropdown>

              {/* LanguageDropdown */}
              <LanguageDropdown />

              {/* FullScreenDropdown */}
              <FullScreenDropdown />

              {/* Dark/Light Mode set */}
              <LightDark
                layoutMode={layoutModeType}
                onChangeLayoutMode={onChangeLayoutMode}
              />

              {/* NotificationDropdown */}
              <NotificationDropdown />

              {/* Active Site Selection Dropdown */}
              {siteList && siteList.length > 0 ? (
                <Dropdown
                  isOpen={siteDropdownOpen}
                  toggle={() => {
                    if (!switchingSite) setSiteDropdownOpen((prev) => !prev);
                  }}
                  className="ms-1 me-2 header-item"
                >
                  <DropdownToggle
                    tag="button"
                    type="button"
                    className="btn btn-light btn-sm d-flex align-items-center justify-content-between gap-2 border px-3 py-1 text-primary fw-semibold"
                    style={{ minWidth: "180px" }}
                    disabled={switchingSite}
                    aria-label="Switch active site"
                  >
                    <span className="d-flex align-items-center gap-2 min-w-0">
                      {switchingSite ? (
                        <Spinner size="sm" aria-hidden="true" />
                      ) : (
                        <i className="ri-building-line fs-15 flex-shrink-0" aria-hidden="true" />
                      )}
                      <span className="text-truncate" style={{ maxWidth: "240px" }}>
                        {siteList.find((s) => String(s.siteId) === String(selectedSiteId))?.siteName || "Select Site"}
                      </span>
                    </span>
                    <i className="ri-arrow-down-s-line fs-14 flex-shrink-0 text-muted" aria-hidden="true" />
                  </DropdownToggle>
                  <DropdownMenu
                    end
                    className="shadow-sm border"
                    style={{ minWidth: "260px", maxHeight: "280px", overflowY: "auto" }}
                  >
                    <DropdownItem header className="fs-11 text-uppercase text-muted">
                      Switch Office / Site
                    </DropdownItem>
                    {siteList.map((site) => {
                      const isActive = String(site.siteId) === String(selectedSiteId);
                      return (
                        <DropdownItem
                          key={site.siteId}
                          active={isActive}
                          onClick={() => handleHeaderSiteSelect(site)}
                          className="d-flex align-items-center justify-content-between gap-2 fs-13"
                        >
                          <span className="text-truncate">{site.siteName}</span>
                          {isActive && <i className="ri-check-line fs-15 flex-shrink-0" aria-hidden="true" />}
                        </DropdownItem>
                      );
                    })}
                  </DropdownMenu>
                </Dropdown>
              ) : null}

              {/* ProfileDropdown */}
              <ProfileDropdown />
            </div>
          </div>
        </div>
      </header>
    </React.Fragment>
  );
};

export default Header;
