import { useCallback as e, useEffect as t, useMemo as n, useRef as r, useState as i } from "react";
import { createPortal as a } from "react-dom";
import { IconArrowUpRight as o, IconCheck as s, IconEye as c, IconLogin as l, IconMessagePlus as u, IconMessages as d, IconPlus as f, IconTrash as p, IconUserPlus as ee, IconX as m } from "@tabler/icons-react";
import { createClient as h } from "@supabase/supabase-js";
import { Fragment as g, jsx as _, jsxs as v } from "react/jsx-runtime";
// src/mettle-comments/supabaseApi.js
var y = "id, project, origin, page, anchor, resolved, resolved_by, created_by, created_at, comments(id, author_id, author_name, body, mentions, created_at)";
function b(e) {
	return {
		id: e.id,
		project: e.project,
		origin: e.origin,
		page: e.page,
		anchor: e.anchor,
		resolved: e.resolved,
		resolvedBy: e.resolved_by,
		createdBy: e.created_by,
		createdAt: Date.parse(e.created_at),
		comments: (e.comments || []).map((e) => ({
			id: e.id,
			author: {
				id: e.author_id,
				name: e.author_name
			},
			body: e.body,
			mentions: e.mentions || [],
			createdAt: Date.parse(e.created_at)
		})).sort((e, t) => e.createdAt - t.createdAt)
	};
}
function x({ data: e, error: t }) {
	if (t) throw Error(t.message);
	return e;
}
function S(e) {
	let t = e?.message || "";
	return /signups? not allowed|otp_disabled|user not found/i.test(t) || e?.code === "otp_disabled" ? "That email hasn't been invited yet. Ask a teammate to invite you." : /rate limit|too many/i.test(t) ? "Too many sign-in emails were sent. Please wait a few minutes and try again." : t || "Something went wrong.";
}
function C(e, t) {
	let n = h(e, t);
	async function r(e) {
		let t = x(await n.from("threads").select(y).eq("id", e).maybeSingle());
		return t ? b(t) : null;
	}
	return {
		auth: {
			async currentUser() {
				let { data: e } = await n.auth.getSession();
				return e.session?.user ?? null;
			},
			onChange(e) {
				let { data: t } = n.auth.onAuthStateChange((t, n) => e(n?.user ?? null));
				return () => t.subscription.unsubscribe();
			},
			async sendLink(e) {
				let { error: t } = await n.auth.signInWithOtp({
					email: e,
					options: {
						shouldCreateUser: !1,
						emailRedirectTo: window.location.origin + window.location.pathname
					}
				});
				if (t) throw Error(S(t));
			},
			async signOut() {
				await n.auth.signOut();
			}
		},
		async getProfile(e) {
			return x(await n.from("profiles").select("id, name").eq("id", e).maybeSingle());
		},
		async saveName(e, t) {
			x(await n.from("profiles").update({ name: t }).eq("id", e));
		},
		async listMembers() {
			return x(await n.from("profiles").select("id, name").order("name"));
		},
		async invite(e) {
			let { data: t, error: r } = await n.functions.invoke("invite-member", { body: { email: e } });
			if (r) {
				let e = await r.context?.json?.().catch(() => null);
				throw Error(e?.error || r.message);
			}
			return t;
		},
		async list(e) {
			return x(await n.from("threads").select(y).eq("project", e).order("created_at")).map(b).filter((e) => e.comments.length > 0);
		},
		async create({ project: e, page: t, anchor: i, body: a, mentions: o = [] }) {
			return r(x(await n.rpc("create_thread", {
				p_project: e,
				p_origin: window.location.origin,
				p_page: t,
				p_anchor: i,
				p_body: a,
				p_mentions: o
			})));
		},
		async reply(e, t, i = []) {
			return x(await n.from("comments").insert({
				thread_id: e,
				body: t,
				mentions: i
			})), r(e);
		},
		async setResolved(e, t, i) {
			return x(await n.from("threads").update({
				resolved: t,
				resolved_by: t && i ? {
					id: i.id,
					name: i.name
				} : null
			}).eq("id", e)), r(e);
		},
		async deleteThread(e) {
			if (!x(await n.from("threads").delete().eq("id", e).select("id")).length) throw Error("Only the person who started a thread can delete it.");
		},
		async deleteComment(e, t) {
			if (!x(await n.from("comments").delete().eq("id", t).select("id")).length) throw Error("You can only delete your own comments.");
			return r(e);
		},
		subscribe(e, { onOpen: t, onError: i } = {}) {
			let a = /* @__PURE__ */ new Map(), o = (t) => {
				clearTimeout(a.get(t)), a.set(t, setTimeout(async () => {
					a.delete(t);
					try {
						let n = await r(t);
						n && n.comments.length > 0 ? e({
							type: "thread",
							thread: n
						}) : n || e({
							type: "delete",
							id: t
						});
					} catch {}
				}, 60));
			}, s = n.channel("mettle-comments").on("postgres_changes", {
				event: "*",
				schema: "public",
				table: "threads"
			}, (t) => {
				t.eventType === "DELETE" ? e({
					type: "delete",
					id: t.old.id
				}) : o(t.new.id);
			}).on("postgres_changes", {
				event: "*",
				schema: "public",
				table: "comments"
			}, (t) => {
				let n = t.eventType === "DELETE" ? t.old.thread_id : t.new.thread_id;
				n ? o(n) : e({ type: "reload" });
			}).subscribe((e) => {
				e === "SUBSCRIBED" ? t?.() : (e === "CHANNEL_ERROR" || e === "TIMED_OUT" || e === "CLOSED") && i?.();
			});
			return () => {
				a.forEach(clearTimeout), n.removeChannel(s);
			};
		}
	};
}
// src/mettle-comments/anchor.js
function w(e) {
	try {
		return document.querySelectorAll(e).length === 1;
	} catch {
		return !1;
	}
}
function T(e) {
	if (!e || e === document.body || e === document.documentElement) return null;
	let t = e.getAttribute("data-comment-id");
	if (t) {
		let e = `[data-comment-id="${CSS.escape(t)}"]`;
		if (w(e)) return e;
	}
	if (e.id && w(`#${CSS.escape(e.id)}`)) return `#${CSS.escape(e.id)}`;
	let n = [], r = e;
	for (; r && r.nodeType === 1 && r !== document.body;) {
		if (r.id && w(`#${CSS.escape(r.id)}`)) return n.unshift(`#${CSS.escape(r.id)}`), n.join(" > ");
		let e = r.tagName.toLowerCase(), t = r.parentElement;
		if (t) {
			let n = [...t.children].filter((e) => e.tagName === r.tagName);
			n.length > 1 && (e += `:nth-of-type(${n.indexOf(r) + 1})`);
		}
		n.unshift(e), r = t;
	}
	return `body > ${n.join(" > ")}`;
}
function te(e) {
	if (!e || e === document.body || e === document.documentElement) return "page";
	let t = e.tagName.toLowerCase(), n = (e.getAttribute("aria-label") || e.alt || e.textContent || "").replace(/\s+/g, " ").trim();
	return n ? `${t} “${n.length > 32 ? `${n.slice(0, 32)}…` : n}”` : t;
}
function ne(e, t, n) {
	let r = T(e), i = r ? e.getBoundingClientRect() : null;
	return {
		selector: r,
		label: te(e),
		offsetX: i && i.width ? (t - i.left) / i.width : 0,
		offsetY: i && i.height ? (n - i.top) / i.height : 0,
		pageX: t + window.scrollX,
		pageY: n + window.scrollY
	};
}
function re(e) {
	if (!e.selector) return null;
	try {
		return document.querySelector(e.selector);
	} catch {
		return null;
	}
}
function ie(e) {
	let t = e.getBoundingClientRect();
	return (t.width > 0 || t.height > 0) && e.getClientRects().length > 0;
}
function ae(e) {
	let t = re(e);
	if (t && ie(t)) {
		let n = t.getBoundingClientRect();
		return {
			x: n.left + window.scrollX + e.offsetX * n.width,
			y: n.top + window.scrollY + e.offsetY * n.height,
			detached: !1,
			hidden: !1
		};
	}
	return {
		x: e.pageX,
		y: e.pageY,
		detached: !t && !!e.selector,
		hidden: !!t
	};
}
function oe(e) {
	let t = re(e), n = !1;
	for (; t;) t.tagName === "DETAILS" && !t.open && (t.open = !0, n = !0), t = t.parentElement;
	return n;
}
// src/mettle-comments/util.js
function se(e = "") {
	let t = 0;
	for (let n of e) t = t * 31 + n.charCodeAt(0) >>> 0;
	return `hsl(${t % 360} 62% 44%)`;
}
function ce(e = "") {
	return e.trim().split(/\s+/).slice(0, 2).map((e) => e[0]).join("").toUpperCase() || "?";
}
function le(e) {
	let t = Math.round((Date.now() - e) / 1e3);
	if (t < 45) return "just now";
	let n = Math.round(t / 60);
	if (n < 60) return `${n}m ago`;
	let r = Math.round(n / 60);
	if (r < 24) return `${r}h ago`;
	let i = Math.round(r / 24);
	return i < 7 ? `${i}d ago` : new Date(e).toLocaleDateString();
}
// src/mettle-comments/MettleComments.jsx
var E = 320, D = "mettle-comments:open-thread", O = 2e3;
function ue() {
	let e = window.location.hash.startsWith("#mc-thread-") ? "" : window.location.hash;
	return window.location.pathname + window.location.search + e;
}
function de(e) {
	return (e || "").split("#")[0];
}
function fe(e) {
	if (e) try {
		let t = e();
		if (t === void 0) return;
		if (JSON.stringify(t).length > O) {
			console.warn(`Mettle Comments: getState() returned more than ${O} characters; not saved.`);
			return;
		}
		return t;
	} catch (e) {
		console.warn("Mettle Comments: getState() failed", e);
		return;
	}
}
var pe = () => new Promise((e) => requestAnimationFrame(() => e())), me = (e) => e.anchor.state !== void 0 && e.anchor.state !== null;
function he(e) {
	let t = ae(e.anchor);
	return t.detached && me(e) ? {
		...t,
		detached: !1,
		hidden: !0
	} : t;
}
function ge(e) {
	return !!e?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
}
var _e = (e) => !!e?.closest?.("[data-mettle-ui]");
function k({ supabaseUrl: p, supabaseKey: h, project: y, page: b, getState: x, restoreState: S, onNavigate: w }) {
	let T = n(() => C(p, h), [p, h]), [re, ie] = i(window.location.pathname), E = b ?? re, O = r(x);
	O.current = x;
	let k = y ?? window.location.host, [j, M] = i(null), [xe, N] = i(!1), [P, F] = i([]), [I, L] = i(!1), [R, z] = i(null), [B, V] = i(null), [H, U] = i(null), [Te, Ee] = i(!1), [W, De] = i(!1), [G, Oe] = i("page"), [K, q] = i(null), [ke, Ae] = i(!0), [je, Me] = i(null), [, Ne] = i(0), [Pe, Fe] = i([]), Ie = r(!1), J = e((e) => {
		F((t) => {
			let n = t.findIndex((t) => t.id === e.id);
			if (n === -1) return [...t, e];
			let r = t.slice();
			return r[n] = e, r;
		});
	}, []), Y = e((e) => Me(e.message || String(e)), []);
	t(() => {
		let e = !0, t = async (t) => {
			if (!t) {
				e && (M(null), N(!0));
				return;
			}
			let n = await T.getProfile(t.id).catch(() => null);
			e && (M((e) => e && e.id === t.id && e.name === (n?.name || e.name) ? e : {
				id: t.id,
				email: t.email,
				name: n?.name || t.email.split("@")[0]
			}), N(!0));
		};
		T.auth.currentUser().then(t);
		let n = T.auth.onChange(t);
		return () => {
			e = !1, n();
		};
	}, [T]), t(() => {
		let e = () => ie(window.location.pathname);
		window.addEventListener("popstate", e), window.addEventListener("hashchange", e);
		let t = setInterval(e, 500);
		return () => {
			window.removeEventListener("popstate", e), window.removeEventListener("hashchange", e), clearInterval(t);
		};
	}, []), t(() => {
		let e = window.location.hash.match(/^#mc-thread-([\w-]+)$/);
		if (e) try {
			sessionStorage.setItem(D, e[1]);
		} catch {}
	}, []);
	let Le = j?.id;
	t(() => {
		if (!Le) {
			F([]);
			return;
		}
		let e = !1, t = () => T.list(k).then((t) => !e && F(t)).catch((t) => !e && Y(t));
		t();
		let n = T.subscribe((e) => {
			e.type === "thread" && e.thread.project === k && J(e.thread), e.type === "delete" && F((t) => t.filter((t) => t.id !== e.id)), e.type === "reload" && t();
		}, {
			onOpen: () => {
				Ae(!0), t();
			},
			onError: () => Ae(!1)
		});
		return () => {
			e = !0, n();
		};
	}, [
		T,
		k,
		J,
		Y,
		Le
	]);
	let X = e(() => {
		T.listMembers().then(Fe).catch(() => {});
	}, [T]);
	t(() => {
		Le ? X() : Fe([]);
	}, [Le, X]);
	let Re = n(() => new Map(Pe.map((e) => [e.id, e])), [Pe]);
	t(() => {
		let e = 0, t = () => {
			cancelAnimationFrame(e), e = requestAnimationFrame(() => Ne((e) => e + 1));
		};
		window.addEventListener("resize", t);
		let n = new ResizeObserver(t);
		n.observe(document.body);
		let r = setInterval(t, 1500);
		return () => {
			cancelAnimationFrame(e), window.removeEventListener("resize", t), n.disconnect(), clearInterval(r);
		};
	}, []), t(() => {
		if (!je) return;
		let e = setTimeout(() => Me(null), 5e3);
		return () => clearTimeout(e);
	}, [je]);
	let ze = e((e) => {
		if (j) return e(j);
		q("signin");
	}, [j]), Be = e(() => {
		ze(() => {
			V(null), U(null), L((e) => !e);
		});
	}, [ze]);
	t(() => {
		if (!I) return;
		let e = document.documentElement;
		e.classList.add("mc-placing");
		let t = (t) => {
			let n = t.target;
			if (_e(n) || n === document.body || n === e) return z(null);
			let r = n.getBoundingClientRect();
			z({
				x: r.left,
				y: r.top,
				w: r.width,
				h: r.height,
				label: te(n)
			});
		}, n = (e) => {
			_e(e.target) || (e.preventDefault(), e.stopPropagation());
		}, r = (e) => {
			_e(e.target) || (e.preventDefault(), e.stopPropagation(), V({ anchor: {
				...ne(e.target, e.clientX, e.clientY),
				url: ue(),
				state: fe(O.current)
			} }), L(!1), z(null));
		}, i = (e) => {
			e.key === "Escape" && (e.stopPropagation(), L(!1), z(null));
		}, a = () => z(null);
		return document.addEventListener("mousemove", t, !0), document.addEventListener("mousedown", n, !0), document.addEventListener("pointerdown", n, !0), document.addEventListener("click", r, !0), document.addEventListener("keydown", i, !0), window.addEventListener("scroll", a, !0), () => {
			e.classList.remove("mc-placing"), document.removeEventListener("mousemove", t, !0), document.removeEventListener("mousedown", n, !0), document.removeEventListener("pointerdown", n, !0), document.removeEventListener("click", r, !0), document.removeEventListener("keydown", i, !0), window.removeEventListener("scroll", a, !0);
		};
	}, [I]), t(() => {
		let e = (e) => {
			e.metaKey || e.ctrlKey || e.altKey || ge(e.target) || K || (e.key === "c" || e.key === "C" ? (e.preventDefault(), Be()) : e.key === "Escape" && (U(null), V(null)));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [Be, K]), t(() => {
		if (I || !H && !B) return;
		let e = (e) => {
			_e(e.target) || (B ? document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim() || V(null) : U(null));
		};
		return document.addEventListener("pointerdown", e, !0), () => document.removeEventListener("pointerdown", e, !0);
	}, [
		I,
		H,
		B
	]);
	let Z = n(() => [...P].sort((e, t) => e.createdAt - t.createdAt), [P]), Q = n(() => Z.filter((e) => e.page === E), [Z, E]), Ve = n(() => {
		let e = /* @__PURE__ */ new Map(), t = /* @__PURE__ */ new Map();
		for (let n of Z) {
			let r = (e.get(n.page) || 0) + 1;
			e.set(n.page, r), t.set(n.id, r);
		}
		return t;
	}, [Z]), He = Q.filter((e) => !e.resolved).length, Ue = Z.filter((e) => !e.resolved).length, We = Q.filter((e) => W || !e.resolved || e.id === H), $ = Q.find((e) => e.id === H) || null, Ge = async (e, t) => {
		try {
			let n = await T.create({
				project: k,
				page: E,
				anchor: B.anchor,
				body: e,
				mentions: t
			});
			J(n), V(null), U(n.id);
		} catch (e) {
			Y(e);
		}
	}, Ke = (e, t, n) => ze(async () => {
		try {
			J(await T.reply(e, t, n));
		} catch (e) {
			Y(e);
		}
	}), qe = (e, t) => ze(async (n) => {
		try {
			J(await T.setResolved(e.id, t, n)), t && !W && U(null);
		} catch (e) {
			Y(e);
		}
	}), Je = async (e) => {
		if (window.confirm("Delete this thread and all its replies?")) try {
			await T.deleteThread(e.id), F((t) => t.filter((t) => t.id !== e.id)), U(null);
		} catch (e) {
			Y(e);
		}
	}, Ye = async (e, t) => {
		try {
			J(await T.deleteComment(e.id, t.id));
		} catch (e) {
			Y(e);
		}
	}, Xe = async (e) => {
		if (me(e) && S) try {
			await S(e.anchor.state);
		} catch (e) {
			console.warn("Mettle Comments: restoreState() failed", e);
		}
		oe(e.anchor), await pe(), await pe(), Ne((e) => e + 1);
	}, Ze = (e) => {
		let t = e.anchor.url || e.page;
		try {
			sessionStorage.setItem(D, e.id);
		} catch {}
		w ? (Ie.current = !1, w(t)) : window.location.assign(t);
	}, Qe = async (e) => {
		V(null);
		let t = de(e.anchor.url) || e.page;
		if (e.page !== E || e.anchor.url && t !== window.location.pathname + window.location.search) {
			Ze(e);
			return;
		}
		he(e).hidden && await Xe(e), U(e.id);
		let { y: n } = ae(e.anchor);
		window.scrollTo({
			top: Math.max(0, n - window.innerHeight / 3),
			behavior: "smooth"
		});
	};
	t(() => {
		if (Ie.current) return;
		let e = null;
		try {
			e = sessionStorage.getItem(D);
		} catch {}
		let t = e && Q.find((t) => t.id === e);
		if (t) {
			try {
				sessionStorage.removeItem(D);
			} catch {}
			Ie.current = !0, setTimeout(() => Qe(t), 300);
		}
	}, [Q]);
	let $e = async (e) => {
		try {
			await T.saveName(j.id, e), M({
				...j,
				name: e
			}), q(null), X();
		} catch (e) {
			Y(e);
		}
	}, et = async () => {
		q(null), Ee(!1), U(null), V(null), L(!1), await T.auth.signOut();
	}, tt = document.documentElement.clientWidth - (Te ? 372 : 0), nt = /* @__PURE__ */ v("div", {
		"data-mettle-ui": !0,
		className: "mc-root",
		children: [
			/* @__PURE__ */ v("div", {
				className: "mc-layer",
				children: [
					We.map((e) => {
						let t = he(e);
						if (t.hidden) return null;
						let n = e.comments[0]?.author;
						return /* @__PURE__ */ v("button", {
							className: `mc-pin${e.resolved ? " is-resolved" : ""}${e.id === H ? " is-open" : ""}${t.detached ? " is-detached" : ""}`,
							style: {
								left: t.x,
								top: t.y,
								"--mc-color": se(n?.id)
							},
							onClick: () => H === e.id ? U(null) : Qe(e),
							title: `#${Ve.get(e.id)} · ${n?.name}`,
							children: [/* @__PURE__ */ _("span", { children: e.resolved ? /* @__PURE__ */ _(s, {
								size: 14,
								stroke: 3
							}) : ce(n?.name) }), e.comments.length > 1 && /* @__PURE__ */ _("em", { children: e.comments.length })]
						}, e.id);
					}),
					B && /* @__PURE__ */ v(g, { children: [/* @__PURE__ */ _("span", {
						className: "mc-pin is-draft",
						style: {
							left: B.anchor.pageX,
							top: B.anchor.pageY,
							"--mc-color": se(j?.id)
						},
						children: /* @__PURE__ */ _("span", { children: /* @__PURE__ */ _(f, {
							size: 14,
							stroke: 3
						}) })
					}), /* @__PURE__ */ v(ve, {
						x: B.anchor.pageX,
						y: B.anchor.pageY,
						docWidth: tt,
						children: [/* @__PURE__ */ v("div", {
							className: "mc-pop-head",
							children: [/* @__PURE__ */ v("span", {
								className: "mc-muted",
								children: ["New comment on ", B.anchor.label]
							}), /* @__PURE__ */ _("button", {
								className: "mc-icon",
								onClick: () => V(null),
								"aria-label": "Cancel",
								children: /* @__PURE__ */ _(m, {})
							})]
						}), /* @__PURE__ */ _(be, {
							autoFocus: !0,
							placeholder: "Leave a comment… Type @ to mention someone",
							submitLabel: "Post",
							onSubmit: Ge,
							onCancel: () => V(null),
							members: Pe,
							selfId: j?.id,
							onMentionStart: X
						})]
					})] }),
					$ && !B && (() => {
						let e = he($);
						return /* @__PURE__ */ _(ve, {
							x: e.x,
							y: e.y,
							docWidth: tt,
							children: /* @__PURE__ */ _(ye, {
								thread: $,
								number: Ve.get($.id),
								user: j,
								members: Pe,
								membersById: Re,
								onMentionStart: X,
								detached: e.detached,
								hidden: e.hidden,
								onReveal: () => Xe($),
								onClose: () => U(null),
								onReply: (e, t) => Ke($.id, e, t),
								onResolve: (e) => qe($, e),
								onDeleteThread: () => Je($),
								onDeleteComment: (e) => Ye($, e)
							})
						});
					})()
				]
			}),
			I && /* @__PURE__ */ v(g, { children: [R && /* @__PURE__ */ _("div", {
				className: "mc-hover",
				style: {
					left: R.x,
					top: R.y,
					width: R.w,
					height: R.h
				},
				children: /* @__PURE__ */ _("span", { children: R.label })
			}), /* @__PURE__ */ v("div", {
				className: "mc-banner",
				children: [
					"Click anything to comment on it · ",
					/* @__PURE__ */ _("kbd", { children: "Esc" }),
					" to cancel"
				]
			})] }),
			Te && (() => {
				let e = (G === "all" ? [...Z].sort((e, t) => e.page === t.page ? e.createdAt - t.createdAt : e.page === E ? -1 : t.page === E ? 1 : e.page.localeCompare(t.page)) : Q).filter((e) => W || !e.resolved), t = (G === "all" ? Z : Q).filter((e) => e.resolved).length, n = null;
				return /* @__PURE__ */ v("aside", {
					className: "mc-panel",
					children: [
						/* @__PURE__ */ v("header", { children: [/* @__PURE__ */ _("strong", { children: "Comments" }), /* @__PURE__ */ _("button", {
							className: "mc-icon",
							onClick: () => Ee(!1),
							"aria-label": "Close",
							children: /* @__PURE__ */ _(m, {})
						})] }),
						/* @__PURE__ */ v("div", {
							className: "mc-tabs",
							role: "tablist",
							children: [/* @__PURE__ */ v("button", {
								role: "tab",
								"aria-selected": G === "page",
								className: G === "page" ? "is-on" : "",
								onClick: () => Oe("page"),
								children: ["This page ", /* @__PURE__ */ _("span", { children: He })]
							}), /* @__PURE__ */ v("button", {
								role: "tab",
								"aria-selected": G === "all",
								className: G === "all" ? "is-on" : "",
								onClick: () => Oe("all"),
								children: ["All pages ", /* @__PURE__ */ _("span", { children: Ue })]
							})]
						}),
						/* @__PURE__ */ v("label", {
							className: "mc-toggle",
							children: [
								/* @__PURE__ */ _("input", {
									type: "checkbox",
									checked: W,
									onChange: (e) => De(e.target.checked)
								}),
								"Show resolved (",
								t,
								")"
							]
						}),
						/* @__PURE__ */ v("ul", { children: [e.map((e) => {
							let t = e.comments[0], r = e.comments[e.comments.length - 1], i = e.page !== E, a = !i && he(e).hidden, s = G === "all" && e.page !== n ? e.page : null;
							return n = e.page, /* @__PURE__ */ v("li", { children: [s && /* @__PURE__ */ v("div", {
								className: "mc-page-heading",
								children: [s, s === E && /* @__PURE__ */ _("span", {
									className: "mc-muted",
									children: " · this page"
								})]
							}), /* @__PURE__ */ v("button", {
								className: e.id === H ? "is-active" : "",
								onClick: () => Qe(e),
								children: [
									/* @__PURE__ */ v("div", {
										className: "mc-row",
										children: [
											/* @__PURE__ */ _(A, { author: t.author }),
											/* @__PURE__ */ _("strong", { children: t.author.name }),
											/* @__PURE__ */ v("span", {
												className: "mc-muted",
												children: [
													"#",
													Ve.get(e.id),
													" · ",
													le(r.createdAt)
												]
											}),
											e.resolved && /* @__PURE__ */ _("span", {
												className: "mc-badge",
												children: "Resolved"
											})
										]
									}),
									/* @__PURE__ */ _("p", { children: t.body }),
									/* @__PURE__ */ v("div", {
										className: "mc-meta",
										children: [
											e.comments.length > 1 && /* @__PURE__ */ v("span", { children: [
												e.comments.length - 1,
												" ",
												e.comments.length === 2 ? "reply" : "replies"
											] }),
											i && /* @__PURE__ */ v("span", {
												className: "mc-goto",
												children: [
													/* @__PURE__ */ _(o, { size: 13 }),
													" Go to ",
													e.anchor.url || e.page
												]
											}),
											a && /* @__PURE__ */ v("span", {
												className: "mc-goto",
												children: [/* @__PURE__ */ _(c, { size: 13 }), " Hidden on this view · click to show"]
											})
										]
									})
								]
							})] }, e.id);
						}), e.length === 0 && /* @__PURE__ */ v("li", {
							className: "mc-empty",
							children: [
								G === "all" ? "No comments in this project yet." : "No comments on this page yet.",
								" Press ",
								/* @__PURE__ */ _("kbd", { children: "C" }),
								" and click anywhere on the page."
							]
						})] })
					]
				});
			})(),
			/* @__PURE__ */ _("div", {
				className: "mc-toolbar",
				children: j ? /* @__PURE__ */ v(g, { children: [
					/* @__PURE__ */ v("button", {
						className: `mc-tool${I ? " is-on" : ""}`,
						onClick: Be,
						title: "Add a comment (C)",
						children: [_(I ? m : u, {}), I ? "Cancel" : "Comment"]
					}),
					/* @__PURE__ */ v("button", {
						className: `mc-tool${Te ? " is-on" : ""}`,
						onClick: () => Ee((e) => !e),
						title: "All comments on this page",
						children: [
							/* @__PURE__ */ _(d, {}),
							"Threads ",
							/* @__PURE__ */ _("span", {
								className: "mc-count",
								children: He
							})
						]
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-tool mc-tool-icon",
						onClick: () => q("invite"),
						title: "Invite a teammate",
						"aria-label": "Invite a teammate",
						children: /* @__PURE__ */ _(ee, {})
					}),
					/* @__PURE__ */ v("button", {
						className: "mc-me",
						onClick: () => q("profile"),
						title: `${j.name} · ${j.email}`,
						children: [/* @__PURE__ */ _(A, { author: j }), !ke && /* @__PURE__ */ _("i", {
							className: "mc-offline",
							title: "Reconnecting…"
						})]
					})
				] }) : xe && /* @__PURE__ */ v("button", {
					className: "mc-tool",
					onClick: () => q("signin"),
					title: "Sign in to see and leave comments",
					children: [/* @__PURE__ */ _(l, {}), "Sign in to comment"]
				})
			}),
			K === "signin" && /* @__PURE__ */ _(Se, {
				onSend: (e) => T.auth.sendLink(e),
				onClose: () => q(null)
			}),
			K === "invite" && j && /* @__PURE__ */ _(Ce, {
				onInvite: (e) => T.invite(e),
				onClose: () => q(null)
			}),
			K === "profile" && j && /* @__PURE__ */ _(we, {
				user: j,
				onSave: $e,
				onSignOut: et,
				onClose: () => q(null)
			}),
			je && /* @__PURE__ */ _("div", {
				className: "mc-toast",
				role: "alert",
				children: je
			})
		]
	});
	return a(nt, document.body);
}
function A({ author: e }) {
	return /* @__PURE__ */ _("span", {
		className: "mc-avatar",
		style: { "--mc-color": se(e?.id) },
		children: ce(e?.name)
	});
}
function ve({ x: e, y: t, docWidth: n, children: r }) {
	let i = window.scrollX + n - 8, a = e + 24;
	return a + E > i && (a = e - 16 - E), a = Math.max(window.scrollX + 8, Math.min(a, i - E)), /* @__PURE__ */ _("div", {
		className: "mc-pop",
		style: {
			left: a,
			top: Math.max(8, t - 20),
			width: E
		},
		children: r
	});
}
function ye({ thread: e, number: n, user: i, members: a, membersById: o, onMentionStart: c, detached: l, hidden: u, onReveal: d, onClose: f, onReply: ee, onResolve: h, onDeleteThread: y, onDeleteComment: b }) {
	let x = r(null), S = e.comments[0]?.author;
	return t(() => {
		x.current?.scrollTo({ top: x.current.scrollHeight });
	}, [e.comments.length]), /* @__PURE__ */ v(g, { children: [
		/* @__PURE__ */ v("div", {
			className: "mc-pop-head",
			children: [/* @__PURE__ */ v("span", {
				className: "mc-muted",
				children: [
					"#",
					n,
					" · ",
					e.anchor.label
				]
			}), /* @__PURE__ */ v("div", {
				className: "mc-actions",
				children: [
					/* @__PURE__ */ _("button", {
						className: `mc-icon${e.resolved ? " is-on" : ""}`,
						onClick: () => h(!e.resolved),
						title: e.resolved ? "Reopen" : "Resolve",
						children: /* @__PURE__ */ _(s, {})
					}),
					i && (e.createdBy === i.id || !e.createdBy && S?.id === i.id) && /* @__PURE__ */ _("button", {
						className: "mc-icon",
						onClick: y,
						title: "Delete thread",
						children: /* @__PURE__ */ _(p, {})
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-icon",
						onClick: f,
						"aria-label": "Close",
						children: /* @__PURE__ */ _(m, {})
					})
				]
			})]
		}),
		l && /* @__PURE__ */ _("div", {
			className: "mc-note",
			children: "The element this was pinned to has changed. Shown at its original spot."
		}),
		u && /* @__PURE__ */ v("div", {
			className: "mc-note",
			children: [
				"This is on part of the page that's hidden right now (e.g. a closed drawer or tab).",
				" ",
				/* @__PURE__ */ _("button", {
					className: "mc-inline-link",
					onClick: d,
					children: "Try to show it"
				})
			]
		}),
		e.resolved && /* @__PURE__ */ v("div", {
			className: "mc-note",
			children: ["Resolved", e.resolvedBy ? ` by ${e.resolvedBy.name}` : ""]
		}),
		/* @__PURE__ */ _("ol", {
			className: "mc-comments",
			ref: x,
			children: e.comments.map((e, t) => /* @__PURE__ */ v("li", { children: [/* @__PURE__ */ v("div", {
				className: "mc-row",
				children: [
					/* @__PURE__ */ _(A, { author: e.author }),
					/* @__PURE__ */ _("strong", { children: e.author.name }),
					/* @__PURE__ */ _("span", {
						className: "mc-muted",
						children: le(e.createdAt)
					}),
					t > 0 && i && e.author.id === i.id && /* @__PURE__ */ _("button", {
						className: "mc-link",
						onClick: () => b(e),
						children: "Delete"
					})
				]
			}), /* @__PURE__ */ _(M, {
				body: e.body,
				mentions: e.mentions,
				membersById: o
			})] }, e.id))
		}),
		/* @__PURE__ */ _(be, {
			placeholder: "Reply… Type @ to mention someone",
			submitLabel: "Reply",
			onSubmit: ee,
			members: a,
			selfId: i?.id,
			onMentionStart: c
		}, e.id)
	] });
}
var j = (e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function M({ body: e, mentions: t, membersById: n }) {
	let r = (t || []).map((e) => n?.get(e)?.name).filter(Boolean);
	if (r.length === 0) return /* @__PURE__ */ _("p", { children: e });
	let i = RegExp(`(${r.map((e) => `@${j(e)}`).sort((e, t) => t.length - e.length).join("|")})`, "g");
	return /* @__PURE__ */ _("p", { children: e.split(i).map((e, t) => t % 2 ? /* @__PURE__ */ _("span", {
		className: "mc-mention",
		children: e
	}, t) : e) });
}
function be({ placeholder: e, submitLabel: t, onSubmit: n, onCancel: a, autoFocus: o, members: s = [], selfId: c, onMentionStart: l }) {
	let [u, d] = i(""), [f, p] = i(!1), [ee, m] = i([]), [h, g] = i(null), [y, b] = i(0), x = r(null), S = h ? s.filter((e) => e.id !== c && e.name.toLowerCase().includes(h.q.toLowerCase())).slice(0, 6) : [], C = (e, t) => {
		let n = e.slice(0, t).match(/(^|\s)@([^\s@]{0,30})$/);
		n ? (h || l?.(), g({
			start: t - n[2].length - 1,
			q: n[2]
		}), b(0)) : h && g(null);
	}, w = (e) => {
		let t = x.current, n = t.selectionStart, r = `@${e.name} `;
		d(u.slice(0, h.start) + r + u.slice(n)), m((t) => t.some((t) => t.id === e.id) ? t : [...t, e]), g(null);
		let i = h.start + r.length;
		requestAnimationFrame(() => {
			t.focus(), t.setSelectionRange(i, i);
		});
	}, T = async () => {
		let e = u.trim();
		if (!e || f) return;
		let t = ee.filter((t) => e.includes(`@${t.name}`)).map((e) => e.id);
		p(!0);
		try {
			await n(e, t), d(""), m([]);
		} finally {
			p(!1);
		}
	};
	return /* @__PURE__ */ v("div", {
		className: "mc-composer",
		children: [
			h && /* @__PURE__ */ v("ul", {
				className: "mc-mentions",
				role: "listbox",
				children: [S.map((e, t) => /* @__PURE__ */ _("li", { children: /* @__PURE__ */ v("button", {
					type: "button",
					role: "option",
					"aria-selected": t === y,
					className: t === y ? "is-active" : "",
					onMouseDown: (t) => {
						t.preventDefault(), w(e);
					},
					onMouseEnter: () => b(t),
					children: [/* @__PURE__ */ _(A, { author: e }), e.name]
				}) }, e.id)), S.length === 0 && /* @__PURE__ */ _("li", {
					className: "mc-mentions-empty",
					children: s.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"
				})]
			}),
			/* @__PURE__ */ _("textarea", {
				ref: x,
				autoFocus: o,
				rows: 2,
				value: u,
				maxLength: 5e3,
				placeholder: e,
				onChange: (e) => {
					d(e.target.value), C(e.target.value, e.target.selectionStart);
				},
				onSelect: (e) => C(e.target.value, e.target.selectionStart),
				onBlur: () => g(null),
				onKeyDown: (e) => {
					if (h && S.length > 0) {
						if (e.key === "ArrowDown" || e.key === "ArrowUp") {
							e.preventDefault();
							let t = e.key === "ArrowDown" ? 1 : -1;
							b((e) => (e + t + S.length) % S.length);
							return;
						}
						if (e.key === "Enter" || e.key === "Tab") {
							e.preventDefault(), w(S[y]);
							return;
						}
					}
					h && e.key === "Escape" ? (e.stopPropagation(), g(null)) : e.key === "Enter" && !e.shiftKey ? (e.preventDefault(), T()) : e.key === "Escape" && a && (e.stopPropagation(), a());
				}
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-composer-foot",
				children: [/* @__PURE__ */ _("span", {
					className: "mc-muted",
					children: "@ to mention · Enter to send"
				}), /* @__PURE__ */ _("button", {
					className: "mc-primary",
					disabled: !u.trim() || f,
					onClick: T,
					children: t
				})]
			})
		]
	});
}
var xe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function N({ title: e, children: t, onClose: n, onSubmit: r }) {
	return /* @__PURE__ */ _("div", {
		className: "mc-backdrop",
		onMouseDown: (e) => e.target === e.currentTarget && n(),
		children: /* @__PURE__ */ v("form", {
			className: "mc-dialog",
			onKeyDown: (e) => e.key === "Escape" && n(),
			onSubmit: (e) => {
				e.preventDefault(), r?.();
			},
			children: [/* @__PURE__ */ _("h2", { children: e }), t]
		})
	});
}
function P({ title: e, intro: t, submitLabel: n, sentText: r, action: a, onClose: o }) {
	let [s, c] = i(""), [l, u] = i({
		busy: !1,
		error: null,
		sent: null
	}), d = s.trim(), f = xe.test(d);
	return l.sent ? /* @__PURE__ */ v(N, {
		title: e,
		onClose: o,
		onSubmit: o,
		children: [/* @__PURE__ */ _("p", {
			className: "mc-muted",
			children: l.sent
		}), /* @__PURE__ */ _("div", {
			className: "mc-dialog-foot",
			children: /* @__PURE__ */ _("button", {
				type: "submit",
				className: "mc-primary",
				autoFocus: !0,
				children: "Done"
			})
		})]
	}) : /* @__PURE__ */ v(N, {
		title: e,
		onClose: o,
		onSubmit: async () => {
			if (f && !l.busy) {
				u({
					busy: !0,
					error: null,
					sent: null
				});
				try {
					let e = await a(d);
					u({
						busy: !1,
						error: null,
						sent: r(d, e)
					});
				} catch (e) {
					u({
						busy: !1,
						error: e.message || String(e),
						sent: null
					});
				}
			}
		},
		children: [
			/* @__PURE__ */ _("p", {
				className: "mc-muted",
				children: t
			}),
			/* @__PURE__ */ v("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Email" }),
					/* @__PURE__ */ _("input", {
						autoFocus: !0,
						type: "email",
						value: s,
						maxLength: 200,
						placeholder: "name@example.com",
						onChange: (e) => c(e.target.value)
					}),
					l.error && /* @__PURE__ */ _("small", {
						className: "mc-error",
						children: l.error
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-dialog-foot",
				children: [/* @__PURE__ */ _("button", {
					type: "button",
					className: "mc-link",
					onClick: o,
					children: "Cancel"
				}), /* @__PURE__ */ _("button", {
					type: "submit",
					className: "mc-primary",
					disabled: !f || l.busy,
					children: l.busy ? "Sending…" : n
				})]
			})
		]
	});
}
function Se({ onSend: e, onClose: t }) {
	return /* @__PURE__ */ _(P, {
		title: "Sign in to comment",
		intro: "Enter the email you were invited with. We'll send you a one-time sign-in link.",
		submitLabel: "Send link",
		sentText: (e) => `Check ${e} for a sign-in link. Open it in this browser to start commenting.`,
		action: e,
		onClose: t
	});
}
function Ce({ onInvite: e, onClose: t }) {
	return /* @__PURE__ */ _(P, {
		title: "Invite a teammate",
		intro: "They'll get an email with a link to join. Once in, they can comment and be @mentioned.",
		submitLabel: "Send invite",
		sentText: (e, t) => t?.alreadyMember ? `${e} already has access. They can sign in with that email.` : `Invite sent to ${e}.`,
		action: e,
		onClose: t
	});
}
function we({ user: e, onSave: t, onSignOut: n, onClose: r }) {
	let [a, o] = i(e.name), s = a.trim();
	return /* @__PURE__ */ v(N, {
		title: "Your profile",
		onClose: r,
		onSubmit: () => s && t(s),
		children: [
			/* @__PURE__ */ v("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Name" }),
					/* @__PURE__ */ _("input", {
						autoFocus: !0,
						value: a,
						maxLength: 60,
						placeholder: "Your name",
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ _("small", {
						className: "mc-muted",
						children: "Shown next to your comments and in @mentions."
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ _("span", { children: "Email" }),
					/* @__PURE__ */ _("div", {
						className: "mc-static",
						children: e.email
					}),
					/* @__PURE__ */ _("small", {
						className: "mc-muted",
						children: "@mention emails go here. Teammates can't see it."
					})
				]
			}),
			/* @__PURE__ */ v("div", {
				className: "mc-dialog-foot",
				children: [
					/* @__PURE__ */ _("button", {
						type: "button",
						className: "mc-link mc-signout",
						onClick: n,
						children: "Sign out"
					}),
					/* @__PURE__ */ _("button", {
						type: "button",
						className: "mc-link",
						onClick: r,
						children: "Cancel"
					}),
					/* @__PURE__ */ _("button", {
						type: "submit",
						className: "mc-primary",
						disabled: !s,
						children: "Save"
					})
				]
			})
		]
	});
}
export { k as MettleComments, C as createSupabaseApi };
