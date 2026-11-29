import { useCallback as e, useEffect as t, useMemo as n, useRef as r, useState as i } from "react";
import { createPortal as a } from "react-dom";
import { IconCheck as o, IconLogin as s, IconMessagePlus as c, IconMessages as l, IconPlus as u, IconTrash as d, IconUserPlus as f, IconX as p } from "@tabler/icons-react";
import { createClient as m } from "@supabase/supabase-js";
import { Fragment as h, jsx as g, jsxs as _ } from "react/jsx-runtime";
// src/mettle-comments/supabaseApi.js
var v = "id, project, origin, page, anchor, resolved, resolved_by, created_by, created_at, comments(id, author_id, author_name, body, mentions, created_at)";
function y(e) {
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
function b({ data: e, error: t }) {
	if (t) throw Error(t.message);
	return e;
}
function x(e) {
	let t = e?.message || "";
	return /signups? not allowed|otp_disabled|user not found/i.test(t) || e?.code === "otp_disabled" ? "That email hasn't been invited yet. Ask a teammate to invite you." : /rate limit|too many/i.test(t) ? "Too many sign-in emails were sent. Please wait a few minutes and try again." : t || "Something went wrong.";
}
function S(e, t) {
	let n = m(e, t);
	async function r(e) {
		let t = b(await n.from("threads").select(v).eq("id", e).maybeSingle());
		return t ? y(t) : null;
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
				if (t) throw Error(x(t));
			},
			async signOut() {
				await n.auth.signOut();
			}
		},
		async getProfile(e) {
			return b(await n.from("profiles").select("id, name").eq("id", e).maybeSingle());
		},
		async saveName(e, t) {
			b(await n.from("profiles").update({ name: t }).eq("id", e));
		},
		async listMembers() {
			return b(await n.from("profiles").select("id, name").order("name"));
		},
		async invite(e) {
			let { data: t, error: r } = await n.functions.invoke("invite-member", { body: { email: e } });
			if (r) {
				let e = await r.context?.json?.().catch(() => null);
				throw Error(e?.error || r.message);
			}
			return t;
		},
		async list(e, t) {
			return b(await n.from("threads").select(v).eq("project", e).eq("page", t).order("created_at")).map(y).filter((e) => e.comments.length > 0);
		},
		async create({ project: e, page: t, anchor: i, body: a, mentions: o = [] }) {
			return r(b(await n.rpc("create_thread", {
				p_project: e,
				p_origin: window.location.origin,
				p_page: t,
				p_anchor: i,
				p_body: a,
				p_mentions: o
			})));
		},
		async reply(e, t, i = []) {
			return b(await n.from("comments").insert({
				thread_id: e,
				body: t,
				mentions: i
			})), r(e);
		},
		async setResolved(e, t, i) {
			return b(await n.from("threads").update({
				resolved: t,
				resolved_by: t && i ? {
					id: i.id,
					name: i.name
				} : null
			}).eq("id", e)), r(e);
		},
		async deleteThread(e) {
			if (!b(await n.from("threads").delete().eq("id", e).select("id")).length) throw Error("Only the person who started a thread can delete it.");
		},
		async deleteComment(e, t) {
			if (!b(await n.from("comments").delete().eq("id", t).select("id")).length) throw Error("You can only delete your own comments.");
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
function C(e) {
	try {
		return document.querySelectorAll(e).length === 1;
	} catch {
		return !1;
	}
}
function w(e) {
	if (!e || e === document.body || e === document.documentElement) return null;
	let t = e.getAttribute("data-comment-id");
	if (t) {
		let e = `[data-comment-id="${CSS.escape(t)}"]`;
		if (C(e)) return e;
	}
	if (e.id && C(`#${CSS.escape(e.id)}`)) return `#${CSS.escape(e.id)}`;
	let n = [], r = e;
	for (; r && r.nodeType === 1 && r !== document.body;) {
		if (r.id && C(`#${CSS.escape(r.id)}`)) return n.unshift(`#${CSS.escape(r.id)}`), n.join(" > ");
		let e = r.tagName.toLowerCase(), t = r.parentElement;
		if (t) {
			let n = [...t.children].filter((e) => e.tagName === r.tagName);
			n.length > 1 && (e += `:nth-of-type(${n.indexOf(r) + 1})`);
		}
		n.unshift(e), r = t;
	}
	return `body > ${n.join(" > ")}`;
}
function T(e) {
	if (!e || e === document.body || e === document.documentElement) return "page";
	let t = e.tagName.toLowerCase(), n = (e.getAttribute("aria-label") || e.alt || e.textContent || "").replace(/\s+/g, " ").trim();
	return n ? `${t} “${n.length > 32 ? `${n.slice(0, 32)}…` : n}”` : t;
}
function ee(e, t, n) {
	let r = w(e), i = r ? e.getBoundingClientRect() : null;
	return {
		selector: r,
		label: T(e),
		offsetX: i && i.width ? (t - i.left) / i.width : 0,
		offsetY: i && i.height ? (n - i.top) / i.height : 0,
		pageX: t + window.scrollX,
		pageY: n + window.scrollY
	};
}
function te(e) {
	if (e.selector) {
		let t = null;
		try {
			t = document.querySelector(e.selector);
		} catch {}
		if (t) {
			let n = t.getBoundingClientRect();
			if (n.width || n.height) return {
				x: n.left + window.scrollX + e.offsetX * n.width,
				y: n.top + window.scrollY + e.offsetY * n.height,
				detached: !1
			};
		}
	}
	return {
		x: e.pageX,
		y: e.pageY,
		detached: !!e.selector
	};
}
// src/mettle-comments/util.js
function ne(e = "") {
	let t = 0;
	for (let n of e) t = t * 31 + n.charCodeAt(0) >>> 0;
	return `hsl(${t % 360} 62% 44%)`;
}
function re(e = "") {
	return e.trim().split(/\s+/).slice(0, 2).map((e) => e[0]).join("").toUpperCase() || "?";
}
function ie(e) {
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
var E = 320, D = "mettle-comments:open-thread";
function ae(e) {
	return !!e?.closest?.("input, textarea, select, [contenteditable=\"true\"]");
}
var O = (e) => !!e?.closest?.("[data-mettle-ui]");
function oe({ supabaseUrl: d, supabaseKey: m, project: v, page: y }) {
	let b = n(() => S(d, m), [d, m]), x = y ?? window.location.pathname, C = v ?? window.location.host, [w, E] = i(null), [oe, A] = i(!1), [j, M] = i([]), [N, P] = i(!1), [F, I] = i(null), [L, R] = i(null), [z, B] = i(null), [V, pe] = i(!1), [H, me] = i(!1), [U, W] = i(null), [he, ge] = i(!0), [G, _e] = i(null), [, ve] = i(0), [K, ye] = i([]), be = r(!1), q = e((e) => {
		M((t) => {
			let n = t.findIndex((t) => t.id === e.id);
			if (n === -1) return [...t, e];
			let r = t.slice();
			return r[n] = e, r;
		});
	}, []), J = e((e) => _e(e.message || String(e)), []);
	t(() => {
		let e = !0, t = async (t) => {
			if (!t) {
				e && (E(null), A(!0));
				return;
			}
			let n = await b.getProfile(t.id).catch(() => null);
			e && (E((e) => e && e.id === t.id && e.name === (n?.name || e.name) ? e : {
				id: t.id,
				email: t.email,
				name: n?.name || t.email.split("@")[0]
			}), A(!0));
		};
		b.auth.currentUser().then(t);
		let n = b.auth.onChange(t);
		return () => {
			e = !1, n();
		};
	}, [b]), t(() => {
		let e = window.location.hash.match(/^#mc-thread-([\w-]+)$/);
		if (e) try {
			sessionStorage.setItem(D, e[1]);
		} catch {}
	}, []);
	let Y = w?.id;
	t(() => {
		if (!Y) {
			M([]);
			return;
		}
		let e = !1, t = () => b.list(C, x).then((t) => !e && M(t)).catch((t) => !e && J(t));
		t();
		let n = b.subscribe((e) => {
			e.type === "thread" && e.thread.project === C && e.thread.page === x && q(e.thread), e.type === "delete" && M((t) => t.filter((t) => t.id !== e.id)), e.type === "reload" && t();
		}, {
			onOpen: () => {
				ge(!0), t();
			},
			onError: () => ge(!1)
		});
		return () => {
			e = !0, n();
		};
	}, [
		b,
		C,
		x,
		q,
		J,
		Y
	]);
	let X = e(() => {
		b.listMembers().then(ye).catch(() => {});
	}, [b]);
	t(() => {
		Y ? X() : ye([]);
	}, [Y, X]);
	let xe = n(() => new Map(K.map((e) => [e.id, e])), [K]);
	t(() => {
		let e = 0, t = () => {
			cancelAnimationFrame(e), e = requestAnimationFrame(() => ve((e) => e + 1));
		};
		window.addEventListener("resize", t);
		let n = new ResizeObserver(t);
		n.observe(document.body);
		let r = setInterval(t, 1500);
		return () => {
			cancelAnimationFrame(e), window.removeEventListener("resize", t), n.disconnect(), clearInterval(r);
		};
	}, []), t(() => {
		if (!G) return;
		let e = setTimeout(() => _e(null), 5e3);
		return () => clearTimeout(e);
	}, [G]);
	let Z = e((e) => {
		if (w) return e(w);
		W("signin");
	}, [w]), Se = e(() => {
		Z(() => {
			R(null), B(null), P((e) => !e);
		});
	}, [Z]);
	t(() => {
		if (!N) return;
		let e = document.documentElement;
		e.classList.add("mc-placing");
		let t = (t) => {
			let n = t.target;
			if (O(n) || n === document.body || n === e) return I(null);
			let r = n.getBoundingClientRect();
			I({
				x: r.left,
				y: r.top,
				w: r.width,
				h: r.height,
				label: T(n)
			});
		}, n = (e) => {
			O(e.target) || (e.preventDefault(), e.stopPropagation());
		}, r = (e) => {
			O(e.target) || (e.preventDefault(), e.stopPropagation(), R({ anchor: ee(e.target, e.clientX, e.clientY) }), P(!1), I(null));
		}, i = (e) => {
			e.key === "Escape" && (e.stopPropagation(), P(!1), I(null));
		}, a = () => I(null);
		return document.addEventListener("mousemove", t, !0), document.addEventListener("mousedown", n, !0), document.addEventListener("pointerdown", n, !0), document.addEventListener("click", r, !0), document.addEventListener("keydown", i, !0), window.addEventListener("scroll", a, !0), () => {
			e.classList.remove("mc-placing"), document.removeEventListener("mousemove", t, !0), document.removeEventListener("mousedown", n, !0), document.removeEventListener("pointerdown", n, !0), document.removeEventListener("click", r, !0), document.removeEventListener("keydown", i, !0), window.removeEventListener("scroll", a, !0);
		};
	}, [N]), t(() => {
		let e = (e) => {
			e.metaKey || e.ctrlKey || e.altKey || ae(e.target) || U || (e.key === "c" || e.key === "C" ? (e.preventDefault(), Se()) : e.key === "Escape" && (B(null), R(null)));
		};
		return document.addEventListener("keydown", e), () => document.removeEventListener("keydown", e);
	}, [Se, U]), t(() => {
		if (N || !z && !L) return;
		let e = (e) => {
			O(e.target) || (L ? document.querySelector("[data-mettle-ui] .mc-pop textarea")?.value.trim() || R(null) : B(null));
		};
		return document.addEventListener("pointerdown", e, !0), () => document.removeEventListener("pointerdown", e, !0);
	}, [
		N,
		z,
		L
	]);
	let Q = n(() => [...j].sort((e, t) => e.createdAt - t.createdAt), [j]), Ce = n(() => new Map(Q.map((e, t) => [e.id, t + 1])), [Q]), we = Q.filter((e) => !e.resolved).length, Te = Q.filter((e) => H || !e.resolved || e.id === z), $ = Q.find((e) => e.id === z) || null, Ee = async (e, t) => {
		try {
			let n = await b.create({
				project: C,
				page: x,
				anchor: L.anchor,
				body: e,
				mentions: t
			});
			q(n), R(null), B(n.id);
		} catch (e) {
			J(e);
		}
	}, De = (e, t, n) => Z(async () => {
		try {
			q(await b.reply(e, t, n));
		} catch (e) {
			J(e);
		}
	}), Oe = (e, t) => Z(async (n) => {
		try {
			q(await b.setResolved(e.id, t, n)), t && !H && B(null);
		} catch (e) {
			J(e);
		}
	}), ke = async (e) => {
		if (window.confirm("Delete this thread and all its replies?")) try {
			await b.deleteThread(e.id), M((t) => t.filter((t) => t.id !== e.id)), B(null);
		} catch (e) {
			J(e);
		}
	}, Ae = async (e, t) => {
		try {
			q(await b.deleteComment(e.id, t.id));
		} catch (e) {
			J(e);
		}
	}, je = (e) => {
		R(null), B(e.id);
		let { y: t } = te(e.anchor);
		window.scrollTo({
			top: Math.max(0, t - window.innerHeight / 3),
			behavior: "smooth"
		});
	};
	t(() => {
		if (be.current) return;
		let e = null;
		try {
			e = sessionStorage.getItem(D);
		} catch {}
		let t = e && j.find((t) => t.id === e);
		if (t) {
			try {
				sessionStorage.removeItem(D);
			} catch {}
			be.current = !0, setTimeout(() => je(t), 300);
		}
	}, [j]);
	let Me = async (e) => {
		try {
			await b.saveName(w.id, e), E({
				...w,
				name: e
			}), W(null), X();
		} catch (e) {
			J(e);
		}
	}, Ne = async () => {
		W(null), pe(!1), B(null), R(null), P(!1), await b.auth.signOut();
	}, Pe = document.documentElement.clientWidth - (V ? 372 : 0), Fe = /* @__PURE__ */ _("div", {
		"data-mettle-ui": !0,
		className: "mc-root",
		children: [
			/* @__PURE__ */ _("div", {
				className: "mc-layer",
				children: [
					Te.map((e) => {
						let t = te(e.anchor), n = e.comments[0]?.author;
						return /* @__PURE__ */ _("button", {
							className: `mc-pin${e.resolved ? " is-resolved" : ""}${e.id === z ? " is-open" : ""}${t.detached ? " is-detached" : ""}`,
							style: {
								left: t.x,
								top: t.y,
								"--mc-color": ne(n?.id)
							},
							onClick: () => z === e.id ? B(null) : je(e),
							title: `#${Ce.get(e.id)} · ${n?.name}`,
							children: [/* @__PURE__ */ g("span", { children: e.resolved ? /* @__PURE__ */ g(o, {
								size: 14,
								stroke: 3
							}) : re(n?.name) }), e.comments.length > 1 && /* @__PURE__ */ g("em", { children: e.comments.length })]
						}, e.id);
					}),
					L && /* @__PURE__ */ _(h, { children: [/* @__PURE__ */ g("span", {
						className: "mc-pin is-draft",
						style: {
							left: L.anchor.pageX,
							top: L.anchor.pageY,
							"--mc-color": ne(w?.id)
						},
						children: /* @__PURE__ */ g("span", { children: /* @__PURE__ */ g(u, {
							size: 14,
							stroke: 3
						}) })
					}), /* @__PURE__ */ _(se, {
						x: L.anchor.pageX,
						y: L.anchor.pageY,
						docWidth: Pe,
						children: [/* @__PURE__ */ _("div", {
							className: "mc-pop-head",
							children: [/* @__PURE__ */ _("span", {
								className: "mc-muted",
								children: ["New comment on ", L.anchor.label]
							}), /* @__PURE__ */ g("button", {
								className: "mc-icon",
								onClick: () => R(null),
								"aria-label": "Cancel",
								children: /* @__PURE__ */ g(p, {})
							})]
						}), /* @__PURE__ */ g(le, {
							autoFocus: !0,
							placeholder: "Leave a comment… Type @ to mention someone",
							submitLabel: "Post",
							onSubmit: Ee,
							onCancel: () => R(null),
							members: K,
							selfId: w?.id,
							onMentionStart: X
						})]
					})] }),
					$ && !L && (() => {
						let e = te($.anchor);
						return /* @__PURE__ */ g(se, {
							x: e.x,
							y: e.y,
							docWidth: Pe,
							children: /* @__PURE__ */ g(ce, {
								thread: $,
								number: Ce.get($.id),
								user: w,
								members: K,
								membersById: xe,
								onMentionStart: X,
								detached: e.detached,
								onClose: () => B(null),
								onReply: (e, t) => De($.id, e, t),
								onResolve: (e) => Oe($, e),
								onDeleteThread: () => ke($),
								onDeleteComment: (e) => Ae($, e)
							})
						});
					})()
				]
			}),
			N && /* @__PURE__ */ _(h, { children: [F && /* @__PURE__ */ g("div", {
				className: "mc-hover",
				style: {
					left: F.x,
					top: F.y,
					width: F.w,
					height: F.h
				},
				children: /* @__PURE__ */ g("span", { children: F.label })
			}), /* @__PURE__ */ _("div", {
				className: "mc-banner",
				children: [
					"Click anything to comment on it · ",
					/* @__PURE__ */ g("kbd", { children: "Esc" }),
					" to cancel"
				]
			})] }),
			V && /* @__PURE__ */ _("aside", {
				className: "mc-panel",
				children: [
					/* @__PURE__ */ _("header", { children: [/* @__PURE__ */ _("div", { children: [/* @__PURE__ */ g("strong", { children: "Comments" }), /* @__PURE__ */ _("span", {
						className: "mc-muted",
						children: [
							" · ",
							we,
							" open"
						]
					})] }), /* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: () => pe(!1),
						"aria-label": "Close",
						children: /* @__PURE__ */ g(p, {})
					})] }),
					/* @__PURE__ */ _("label", {
						className: "mc-toggle",
						children: [
							/* @__PURE__ */ g("input", {
								type: "checkbox",
								checked: H,
								onChange: (e) => me(e.target.checked)
							}),
							"Show resolved (",
							Q.length - we,
							")"
						]
					}),
					/* @__PURE__ */ _("ul", { children: [Q.filter((e) => H || !e.resolved).map((e) => {
						let t = e.comments[0], n = e.comments[e.comments.length - 1];
						return /* @__PURE__ */ g("li", { children: /* @__PURE__ */ _("button", {
							className: e.id === z ? "is-active" : "",
							onClick: () => je(e),
							children: [
								/* @__PURE__ */ _("div", {
									className: "mc-row",
									children: [
										/* @__PURE__ */ g(k, { author: t.author }),
										/* @__PURE__ */ g("strong", { children: t.author.name }),
										/* @__PURE__ */ _("span", {
											className: "mc-muted",
											children: [
												"#",
												Ce.get(e.id),
												" · ",
												ie(n.createdAt)
											]
										}),
										e.resolved && /* @__PURE__ */ g("span", {
											className: "mc-badge",
											children: "Resolved"
										})
									]
								}),
								/* @__PURE__ */ g("p", { children: t.body }),
								e.comments.length > 1 && /* @__PURE__ */ _("span", {
									className: "mc-muted",
									children: [
										e.comments.length - 1,
										" ",
										e.comments.length === 2 ? "reply" : "replies"
									]
								})
							]
						}) }, e.id);
					}), Q.length === 0 && /* @__PURE__ */ _("li", {
						className: "mc-empty",
						children: [
							"No comments yet. Press ",
							/* @__PURE__ */ g("kbd", { children: "C" }),
							" and click anywhere on the page."
						]
					})] })
				]
			}),
			/* @__PURE__ */ g("div", {
				className: "mc-toolbar",
				children: w ? /* @__PURE__ */ _(h, { children: [
					/* @__PURE__ */ _("button", {
						className: `mc-tool${N ? " is-on" : ""}`,
						onClick: Se,
						title: "Add a comment (C)",
						children: [g(N ? p : c, {}), N ? "Cancel" : "Comment"]
					}),
					/* @__PURE__ */ _("button", {
						className: `mc-tool${V ? " is-on" : ""}`,
						onClick: () => pe((e) => !e),
						title: "All comments on this page",
						children: [
							/* @__PURE__ */ g(l, {}),
							"Threads ",
							/* @__PURE__ */ g("span", {
								className: "mc-count",
								children: we
							})
						]
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-tool mc-tool-icon",
						onClick: () => W("invite"),
						title: "Invite a teammate",
						"aria-label": "Invite a teammate",
						children: /* @__PURE__ */ g(f, {})
					}),
					/* @__PURE__ */ _("button", {
						className: "mc-me",
						onClick: () => W("profile"),
						title: `${w.name} · ${w.email}`,
						children: [/* @__PURE__ */ g(k, { author: w }), !he && /* @__PURE__ */ g("i", {
							className: "mc-offline",
							title: "Reconnecting…"
						})]
					})
				] }) : oe && /* @__PURE__ */ _("button", {
					className: "mc-tool",
					onClick: () => W("signin"),
					title: "Sign in to see and leave comments",
					children: [/* @__PURE__ */ g(s, {}), "Sign in to comment"]
				})
			}),
			U === "signin" && /* @__PURE__ */ g(ue, {
				onSend: (e) => b.auth.sendLink(e),
				onClose: () => W(null)
			}),
			U === "invite" && w && /* @__PURE__ */ g(de, {
				onInvite: (e) => b.invite(e),
				onClose: () => W(null)
			}),
			U === "profile" && w && /* @__PURE__ */ g(fe, {
				user: w,
				onSave: Me,
				onSignOut: Ne,
				onClose: () => W(null)
			}),
			G && /* @__PURE__ */ g("div", {
				className: "mc-toast",
				role: "alert",
				children: G
			})
		]
	});
	return a(Fe, document.body);
}
function k({ author: e }) {
	return /* @__PURE__ */ g("span", {
		className: "mc-avatar",
		style: { "--mc-color": ne(e?.id) },
		children: re(e?.name)
	});
}
function se({ x: e, y: t, docWidth: n, children: r }) {
	let i = window.scrollX + n - 8, a = e + 24;
	return a + E > i && (a = e - 16 - E), a = Math.max(window.scrollX + 8, Math.min(a, i - E)), /* @__PURE__ */ g("div", {
		className: "mc-pop",
		style: {
			left: a,
			top: Math.max(8, t - 20),
			width: E
		},
		children: r
	});
}
function ce({ thread: e, number: n, user: i, members: a, membersById: s, onMentionStart: c, detached: l, onClose: u, onReply: f, onResolve: m, onDeleteThread: v, onDeleteComment: y }) {
	let b = r(null), x = e.comments[0]?.author;
	return t(() => {
		b.current?.scrollTo({ top: b.current.scrollHeight });
	}, [e.comments.length]), /* @__PURE__ */ _(h, { children: [
		/* @__PURE__ */ _("div", {
			className: "mc-pop-head",
			children: [/* @__PURE__ */ _("span", {
				className: "mc-muted",
				children: [
					"#",
					n,
					" · ",
					e.anchor.label
				]
			}), /* @__PURE__ */ _("div", {
				className: "mc-actions",
				children: [
					/* @__PURE__ */ g("button", {
						className: `mc-icon${e.resolved ? " is-on" : ""}`,
						onClick: () => m(!e.resolved),
						title: e.resolved ? "Reopen" : "Resolve",
						children: /* @__PURE__ */ g(o, {})
					}),
					i && (e.createdBy === i.id || !e.createdBy && x?.id === i.id) && /* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: v,
						title: "Delete thread",
						children: /* @__PURE__ */ g(d, {})
					}),
					/* @__PURE__ */ g("button", {
						className: "mc-icon",
						onClick: u,
						"aria-label": "Close",
						children: /* @__PURE__ */ g(p, {})
					})
				]
			})]
		}),
		l && /* @__PURE__ */ g("div", {
			className: "mc-note",
			children: "The element this was pinned to has changed. Shown at its original spot."
		}),
		e.resolved && /* @__PURE__ */ _("div", {
			className: "mc-note",
			children: ["Resolved", e.resolvedBy ? ` by ${e.resolvedBy.name}` : ""]
		}),
		/* @__PURE__ */ g("ol", {
			className: "mc-comments",
			ref: b,
			children: e.comments.map((e, t) => /* @__PURE__ */ _("li", { children: [/* @__PURE__ */ _("div", {
				className: "mc-row",
				children: [
					/* @__PURE__ */ g(k, { author: e.author }),
					/* @__PURE__ */ g("strong", { children: e.author.name }),
					/* @__PURE__ */ g("span", {
						className: "mc-muted",
						children: ie(e.createdAt)
					}),
					t > 0 && i && e.author.id === i.id && /* @__PURE__ */ g("button", {
						className: "mc-link",
						onClick: () => y(e),
						children: "Delete"
					})
				]
			}), /* @__PURE__ */ g(j, {
				body: e.body,
				mentions: e.mentions,
				membersById: s
			})] }, e.id))
		}),
		/* @__PURE__ */ g(le, {
			placeholder: "Reply… Type @ to mention someone",
			submitLabel: "Reply",
			onSubmit: f,
			members: a,
			selfId: i?.id,
			onMentionStart: c
		}, e.id)
	] });
}
var A = (e) => e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function j({ body: e, mentions: t, membersById: n }) {
	let r = (t || []).map((e) => n?.get(e)?.name).filter(Boolean);
	if (r.length === 0) return /* @__PURE__ */ g("p", { children: e });
	let i = RegExp(`(${r.map((e) => `@${A(e)}`).sort((e, t) => t.length - e.length).join("|")})`, "g");
	return /* @__PURE__ */ g("p", { children: e.split(i).map((e, t) => t % 2 ? /* @__PURE__ */ g("span", {
		className: "mc-mention",
		children: e
	}, t) : e) });
}
function le({ placeholder: e, submitLabel: t, onSubmit: n, onCancel: a, autoFocus: o, members: s = [], selfId: c, onMentionStart: l }) {
	let [u, d] = i(""), [f, p] = i(!1), [m, h] = i([]), [v, y] = i(null), [b, x] = i(0), S = r(null), C = v ? s.filter((e) => e.id !== c && e.name.toLowerCase().includes(v.q.toLowerCase())).slice(0, 6) : [], w = (e, t) => {
		let n = e.slice(0, t).match(/(^|\s)@([^\s@]{0,30})$/);
		n ? (v || l?.(), y({
			start: t - n[2].length - 1,
			q: n[2]
		}), x(0)) : v && y(null);
	}, T = (e) => {
		let t = S.current, n = t.selectionStart, r = `@${e.name} `;
		d(u.slice(0, v.start) + r + u.slice(n)), h((t) => t.some((t) => t.id === e.id) ? t : [...t, e]), y(null);
		let i = v.start + r.length;
		requestAnimationFrame(() => {
			t.focus(), t.setSelectionRange(i, i);
		});
	}, ee = async () => {
		let e = u.trim();
		if (!e || f) return;
		let t = m.filter((t) => e.includes(`@${t.name}`)).map((e) => e.id);
		p(!0);
		try {
			await n(e, t), d(""), h([]);
		} finally {
			p(!1);
		}
	};
	return /* @__PURE__ */ _("div", {
		className: "mc-composer",
		children: [
			v && /* @__PURE__ */ _("ul", {
				className: "mc-mentions",
				role: "listbox",
				children: [C.map((e, t) => /* @__PURE__ */ g("li", { children: /* @__PURE__ */ _("button", {
					type: "button",
					role: "option",
					"aria-selected": t === b,
					className: t === b ? "is-active" : "",
					onMouseDown: (t) => {
						t.preventDefault(), T(e);
					},
					onMouseEnter: () => x(t),
					children: [/* @__PURE__ */ g(k, { author: e }), e.name]
				}) }, e.id)), C.length === 0 && /* @__PURE__ */ g("li", {
					className: "mc-mentions-empty",
					children: s.length <= 1 ? "Teammates appear here once they've set their name." : "No matching teammates"
				})]
			}),
			/* @__PURE__ */ g("textarea", {
				ref: S,
				autoFocus: o,
				rows: 2,
				value: u,
				maxLength: 5e3,
				placeholder: e,
				onChange: (e) => {
					d(e.target.value), w(e.target.value, e.target.selectionStart);
				},
				onSelect: (e) => w(e.target.value, e.target.selectionStart),
				onBlur: () => y(null),
				onKeyDown: (e) => {
					if (v && C.length > 0) {
						if (e.key === "ArrowDown" || e.key === "ArrowUp") {
							e.preventDefault();
							let t = e.key === "ArrowDown" ? 1 : -1;
							x((e) => (e + t + C.length) % C.length);
							return;
						}
						if (e.key === "Enter" || e.key === "Tab") {
							e.preventDefault(), T(C[b]);
							return;
						}
					}
					v && e.key === "Escape" ? (e.stopPropagation(), y(null)) : e.key === "Enter" && !e.shiftKey ? (e.preventDefault(), ee()) : e.key === "Escape" && a && (e.stopPropagation(), a());
				}
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-composer-foot",
				children: [/* @__PURE__ */ g("span", {
					className: "mc-muted",
					children: "@ to mention · Enter to send"
				}), /* @__PURE__ */ g("button", {
					className: "mc-primary",
					disabled: !u.trim() || f,
					onClick: ee,
					children: t
				})]
			})
		]
	});
}
var M = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function N({ title: e, children: t, onClose: n, onSubmit: r }) {
	return /* @__PURE__ */ g("div", {
		className: "mc-backdrop",
		onMouseDown: (e) => e.target === e.currentTarget && n(),
		children: /* @__PURE__ */ _("form", {
			className: "mc-dialog",
			onKeyDown: (e) => e.key === "Escape" && n(),
			onSubmit: (e) => {
				e.preventDefault(), r?.();
			},
			children: [/* @__PURE__ */ g("h2", { children: e }), t]
		})
	});
}
function P({ title: e, intro: t, submitLabel: n, sentText: r, action: a, onClose: o }) {
	let [s, c] = i(""), [l, u] = i({
		busy: !1,
		error: null,
		sent: null
	}), d = s.trim(), f = M.test(d);
	return l.sent ? /* @__PURE__ */ _(N, {
		title: e,
		onClose: o,
		onSubmit: o,
		children: [/* @__PURE__ */ g("p", {
			className: "mc-muted",
			children: l.sent
		}), /* @__PURE__ */ g("div", {
			className: "mc-dialog-foot",
			children: /* @__PURE__ */ g("button", {
				type: "submit",
				className: "mc-primary",
				autoFocus: !0,
				children: "Done"
			})
		})]
	}) : /* @__PURE__ */ _(N, {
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
			/* @__PURE__ */ g("p", {
				className: "mc-muted",
				children: t
			}),
			/* @__PURE__ */ _("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Email" }),
					/* @__PURE__ */ g("input", {
						autoFocus: !0,
						type: "email",
						value: s,
						maxLength: 200,
						placeholder: "name@example.com",
						onChange: (e) => c(e.target.value)
					}),
					l.error && /* @__PURE__ */ g("small", {
						className: "mc-error",
						children: l.error
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-dialog-foot",
				children: [/* @__PURE__ */ g("button", {
					type: "button",
					className: "mc-link",
					onClick: o,
					children: "Cancel"
				}), /* @__PURE__ */ g("button", {
					type: "submit",
					className: "mc-primary",
					disabled: !f || l.busy,
					children: l.busy ? "Sending…" : n
				})]
			})
		]
	});
}
function ue({ onSend: e, onClose: t }) {
	return /* @__PURE__ */ g(P, {
		title: "Sign in to comment",
		intro: "Enter the email you were invited with. We'll send you a one-time sign-in link.",
		submitLabel: "Send link",
		sentText: (e) => `Check ${e} for a sign-in link. Open it in this browser to start commenting.`,
		action: e,
		onClose: t
	});
}
function de({ onInvite: e, onClose: t }) {
	return /* @__PURE__ */ g(P, {
		title: "Invite a teammate",
		intro: "They'll get an email with a link to join. Once in, they can comment and be @mentioned.",
		submitLabel: "Send invite",
		sentText: (e, t) => t?.alreadyMember ? `${e} already has access. They can sign in with that email.` : `Invite sent to ${e}.`,
		action: e,
		onClose: t
	});
}
function fe({ user: e, onSave: t, onSignOut: n, onClose: r }) {
	let [a, o] = i(e.name), s = a.trim();
	return /* @__PURE__ */ _(N, {
		title: "Your profile",
		onClose: r,
		onSubmit: () => s && t(s),
		children: [
			/* @__PURE__ */ _("label", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Name" }),
					/* @__PURE__ */ g("input", {
						autoFocus: !0,
						value: a,
						maxLength: 60,
						placeholder: "Your name",
						onChange: (e) => o(e.target.value)
					}),
					/* @__PURE__ */ g("small", {
						className: "mc-muted",
						children: "Shown next to your comments and in @mentions."
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-field",
				children: [
					/* @__PURE__ */ g("span", { children: "Email" }),
					/* @__PURE__ */ g("div", {
						className: "mc-static",
						children: e.email
					}),
					/* @__PURE__ */ g("small", {
						className: "mc-muted",
						children: "@mention emails go here. Teammates can't see it."
					})
				]
			}),
			/* @__PURE__ */ _("div", {
				className: "mc-dialog-foot",
				children: [
					/* @__PURE__ */ g("button", {
						type: "button",
						className: "mc-link mc-signout",
						onClick: n,
						children: "Sign out"
					}),
					/* @__PURE__ */ g("button", {
						type: "button",
						className: "mc-link",
						onClick: r,
						children: "Cancel"
					}),
					/* @__PURE__ */ g("button", {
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
export { oe as MettleComments, S as createSupabaseApi };
