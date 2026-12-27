import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PropTypes from "prop-types";
import { Collapse, Container } from 'reactstrap';
import withRouter from '../../Components/Common/withRouter';

import logoSm from "../../assets/images/logo-sm.png";
//i18n
import { withTranslation } from "react-i18next";

// Import Data
import navdata from "../LayoutMenuData";
import VerticalLayout from "../VerticalLayouts";

//SimpleBar
import SimpleBar from "simplebar-react";

const TwoColumnLayout = (props) => {
    const navData = navdata().props.children;
    const activateParentDropdown = useCallback((item) => {
        item.classList.add("active");
        let parentCollapseDiv = item.closest(".collapse.menu-dropdown");
        if (parentCollapseDiv) {
            // to set aria expand true remaining
            parentCollapseDiv.classList.add("show");
            parentCollapseDiv.parentElement.children[0].classList.add("active");
            parentCollapseDiv.parentElement.children[0].setAttribute("aria-expanded", "true");
            if (parentCollapseDiv.parentElement.closest(".collapse.menu-dropdown")) {
                parentCollapseDiv.parentElement.closest(".collapse").classList.add("show");
                const parentParentCollapse = parentCollapseDiv.parentElement.closest(".collapse").previousElementSibling;
                if (parentParentCollapse) {
                    parentParentCollapse.classList.add("active");
                    if (parentParentCollapse.closest(".collapse.menu-dropdown")) {
                        parentParentCollapse.closest(".collapse.menu-dropdown").classList.add("show");
                    }
                }
            }
            activateIconSidebarActive(parentCollapseDiv.getAttribute("id"));
            return false;
        }
        return false;
    }, []);

    const path = props.router.location.pathname;

    function activateIconSidebarActive(id) {
        if (!id) return;
        var menu = document.querySelector("#two-column-menu .simplebar-content-wrapper a[subitems='" + id + "'].nav-icon");
        if (!menu) {
            var allIcons = document.querySelectorAll("#two-column-menu .simplebar-content-wrapper a.nav-icon");
            allIcons.forEach((icon) => {
                var subAttr = icon.getAttribute("subitems");
                var hrefAttr = icon.getAttribute("href");
                if (
                    (subAttr && subAttr.toLowerCase().replace(/[-_]/g, '') === id.toLowerCase().replace(/[-_]/g, '')) ||
                    (hrefAttr && hrefAttr.endsWith("/" + id))
                ) {
                    menu = icon;
                }
            });
        }
        if (menu) {
            menu.classList.add("active");
        }
    }

    const removeActivation = (items) => {
        let activeItems = items.filter((x) => x.classList.contains("active"));
        activeItems.forEach((item) => {
            if (item.classList.contains("menu-link")) {
                if (!item.classList.contains("active")) {
                    item.setAttribute("aria-expanded", false);
                }
                item.nextElementSibling.classList.remove("show");
            }
            if (item.classList.contains("nav-link")) {
                if (item.nextElementSibling) {
                    item.nextElementSibling.classList.remove("show");
                }
                item.setAttribute("aria-expanded", false);
            }
            item.classList.remove("active");
        });

        const ul = document.getElementById("two-column-menu");
        if (ul) {
            const iconItems = ul.getElementsByTagName("a");
            let itemsArray = [...iconItems];
            let activeIconItems = itemsArray.filter((x) => x.classList.contains("active"));
            activeIconItems.forEach((item) => {
                item.classList.remove("active");
                var id = item.getAttribute("subitems");
                if (document.getElementById(id))
                    document.getElementById(id).classList.remove("show");
            });
        }
    };

    const initMenu = useCallback(() => {
        const pathName = process.env.PUBLIC_URL + path;
        const ul = document.getElementById("navbar-nav");
        const items = ul ? ul.getElementsByTagName("a") : [];
        let itemsArray = [...items]; // converts NodeList to Array
        removeActivation(itemsArray);
        let matchingMenuItem = itemsArray.find((x) => {
            return x.pathname === pathName;
        });
        if (matchingMenuItem) {
            activateParentDropdown(matchingMenuItem);
        } else {
            let id = pathName.replace(process.env.PUBLIC_URL || '', '');
            id = id.replace("/", "");
            if (id) {
                activateIconSidebarActive(id);
            }
        }
    }, [path, activateParentDropdown]);

    // Scroll to top only on actual route/path change, NOT on every render
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        initMenu();
    }, [path]);

    // Resize sidebar
    const [isMenu, setIsMenu] = useState("twocolumn");
    const windowResizeHover = () => {
        initMenu();
        var windowSize = document.documentElement.clientWidth;
        if (windowSize < 767) {
            document.documentElement.setAttribute("data-layout", "vertical");
            setIsMenu('vertical');
        }
        else {
            document.documentElement.setAttribute("data-layout", "twocolumn");
            setIsMenu('twocolumn');
        }
    };

    useEffect(function setupListener() {
        if (props.layoutType === 'twocolumn') {
            window.addEventListener('resize', windowResizeHover);

            // remove classname when component will unmount
            return function cleanupListener() {
                window.removeEventListener('resize', windowResizeHover);
            };
        }
    });

    return (
        <React.Fragment>
            {isMenu === "twocolumn" ?
                <div id="scrollbar" style={{ height: "100%" }}>
                    <Container fluid className="p-0 h-100">
                        <div id="two-column-menu" style={{ height: "100%" }}>
                            <SimpleBar
                                className="twocolumn-iconview"
                                style={{ height: "100%", maxHeight: "100vh" }}
                                autoHide={false}
                            >
                                <Link to="#" className="logo">
                                    <img src={logoSm} alt="" height="22" />
                                </Link>
                                {(navData || []).map((item, key) => {
                                    if (item.show) {
                                        return (
                                            <React.Fragment key={key}>
                                                {item.icon && (
                                                    item.subItems ? (
                                                        <li>
                                                            <Link
                                                                onClick={item.click}
                                                                to="#"
                                                                subitems={item.id}
                                                                className="nav-icon position-relative"
                                                                data-bs-toggle="collapse">
                                                                <i className={item.icon}></i>
                                                                {item.badge ? React.cloneElement(item.badge, { compact: true }) : null}
                                                            </Link>
                                                        </li>
                                                    ) : (
                                                        <li>
                                                            <Link
                                                                to={item.link ? item.link : "/#"}
                                                                subitems={item.id}
                                                                className="nav-icon position-relative"
                                                                onClick={() => {
                                                                    document.body.classList.remove("twocolumn-panel");
                                                                    const ul = document.getElementById("two-column-menu");
                                                                    if (ul) {
                                                                        const iconItems = ul.querySelectorAll(".nav-icon.active");
                                                                        iconItems.forEach((it) => it.classList.remove("active"));
                                                                    }
                                                                    document.querySelectorAll(".collapse.menu-dropdown.show").forEach((el) => {
                                                                        el.classList.remove("show");
                                                                    });
                                                                }}
                                                            >
                                                                <i className={item.icon}></i>
                                                                {item.badge ? React.cloneElement(item.badge, { compact: true }) : null}
                                                            </Link>
                                                        </li>
                                                    )
                                                )}
                                            </React.Fragment>
                                        );
                                    } else {
                                        return null;
                                    }
                                })}

                            </SimpleBar>
                        </div>
                        <SimpleBar
                            id="navbar-nav"
                            className="navbar-nav"
                            style={{ height: "calc(100vh - 70px)", maxHeight: "calc(100vh - 70px)" }}
                            autoHide={false}
                        >
                            {(navData || []).map((item, key) => {
                                if (item.show) {
                                    return (
                                        <React.Fragment key={key}>
                                            {item.subItems ? (
                                                <li className="nav-item">
                                                    <Collapse
                                                        className="menu-dropdown"
                                                        isOpen={item.stateVariables}
                                                        id={item.id}>
                                                        <ul className="nav nav-sm flex-column test">
                                                            {/* subItms  */}
                                                            {item.subItems && ((item.subItems || []).map((subItem, key) => {
                                                                if (subItem.show) {
                                                                    return (
                                                                        <React.Fragment key={key}>
                                                                            {!subItem.isChildItem ? (
                                                                                <li className="nav-item">
                                                                                    <Link
                                                                                        to={subItem.link ? subItem.link : "/#"}
                                                                                        className="nav-link"
                                                                                    >
                                                                                        {props.t(subItem.label)}
                                                                                        {subItem.badgeName ?
                                                                                            <span className={"badge badge-pill bg-" + subItem.badgeColor} data-key="t-new">{subItem.badgeName}</span>
                                                                                            : null}
                                                                                    </Link>
                                                                                </li>
                                                                            ) : (
                                                                                <li className="nav-item">
                                                                                    <Link
                                                                                        onClick={subItem.click}
                                                                                        className="nav-link"
                                                                                        to="/#"
                                                                                        data-bs-toggle="collapse"
                                                                                    > {props.t(subItem.label)}
                                                                                        {subItem.badgeName ?
                                                                                            <span className={"badge badge-pill bg-" + subItem.badgeColor} data-key="t-new">{subItem.badgeName}</span>
                                                                                            : null}
                                                                                    </Link>
                                                                                    <Collapse className="menu-dropdown" isOpen={subItem.stateVariables} id={item.id}>
                                                                                        <ul className="nav nav-sm flex-column">
                                                                                            {/* child subItms  */}
                                                                                            {subItem.childItems && (
                                                                                                (subItem.childItems || []).map((childItem, key) => {
                                                                                                    if (childItem.show) {
                                                                                                        return (
                                                                                                            <li className="nav-item" key={key}>
                                                                                                                <Link
                                                                                                                    to={childItem.link ? childItem.link : "/#"}
                                                                                                                    onClick={childItem.click}
                                                                                                                    className="nav-link" >
                                                                                                                    {props.t(childItem.label)}

                                                                                                                </Link>
                                                                                                                <Collapse className="menu-dropdown" isOpen={childItem.stateVariables} id={item.id}>
                                                                                                                    <ul className="nav nav-sm flex-column">
                                                                                                                        {/* child subChildItems  */}
                                                                                                                        {childItem.isChildItem && (
                                                                                                                            (childItem.childItems || []).map((subChildItem, key) => {
                                                                                                                                if (subChildItem.show) {
                                                                                                                                    return (
                                                                                                                                        <li className="nav-item" key={key} >
                                                                                                                                            <Link
                                                                                                                                                to={subChildItem.link ? subChildItem.link : "/#"}
                                                                                                                                                className="nav-link">
                                                                                                                                                {props.t(subChildItem.label)}
                                                                                                                                            </Link>
                                                                                                                                        </li>
                                                                                                                                    );
                                                                                                                                } else {
                                                                                                                                    return null;
                                                                                                                                }
                                                                                                                            })
                                                                                                                        )}
                                                                                                                    </ul>
                                                                                                                </Collapse>
                                                                                                            </li>
                                                                                                        );
                                                                                                    } else {
                                                                                                        return null;
                                                                                                    }
                                                                                                })
                                                                                            )}
                                                                                        </ul>
                                                                                    </Collapse>
                                                                                </li>
                                                                            )}
                                                                        </React.Fragment>
                                                                    );
                                                                } else {
                                                                    return null;
                                                                }
                                                            }))}
                                                        </ul>

                                                    </Collapse>
                                                </li>
                                            ) : null}
                                        </React.Fragment>
                                    );
                                } else {
                                    return null;
                                }
                            })}
                        </SimpleBar>
                    </Container>
                </div>
                :
                <SimpleBar id="scrollbar" className="h-100">
                    <Container fluid>
                        <div id="two-column-menu"></div>
                        <ul className="navbar-nav" id="navbar-nav">
                            <VerticalLayout layoutType={props.layoutType} formStatus={props.formStatus} />
                        </ul>
                    </Container>
                </SimpleBar>
            }
        </React.Fragment >
    );
};

TwoColumnLayout.propTypes = {
    location: PropTypes.object,
    t: PropTypes.any,
    layoutType: PropTypes.string,
    formStatus: PropTypes.object,
};

export default withRouter(withTranslation()(TwoColumnLayout));
