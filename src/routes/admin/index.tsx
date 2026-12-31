import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AlertTriangle, Boxes, BriefcaseBusiness, Handshake, LogOut, RefreshCw } from "lucide-react"

import { PageHeader } from "@/components/admin/PageHeader"
import { getDashboardStats } from "@/features/dashboard/api/getDashboardStats"
import { DashboardStats as DashboardStatsCards } from "@/features/dashboard/components/DashboardStats"
import { PopularServices } from "@/features/dashboard/components/PopularServices"
import { RecentQuotes } from "@/features/dashboard/components/RecentQuotes"
import { StatusChart } from "@/features/dashboard/components/StatusChart"
import type {
  PopularService,
  RecentQuote,
  StatusSummary,
} from "@/features/dashboard/types"
import { supabase } from "@/lib/supabase"
import { visitSummary, type VisitTotal } from "@/lib/visit-summary"
import { useLanguage } from "@/lib/language"

type AdminProfile = {
  id: string
  full_name: string
  role: "admin" | "super_admin"
  is_active: boolean
}

type DashboardData = {
  totalQuotes: number
  totalCustomers: number
  activeQuotes: number
  completedQuotes: number
  partnerApplications: number
  newPartnerApplications: number
  subcontractingOpportunities: number
  activePartners: number
  inventoryItems: number
  lowStockItems: number
  inventoryValue: number
  operatingRevenue: number
  operatingExpenses: number
  operatingResult: number
  partnerDue: number
}

const initialDashboardData: DashboardData = {
  totalQuotes: 0,
  totalCustomers: 0,
  activeQuotes: 0,
  completedQuotes: 0,
  partnerApplications: 0,
  newPartnerApplications: 0,
  subcontractingOpportunities: 0,
  activePartners: 0,
  inventoryItems: 0,
  lowStockItems: 0,
  inventoryValue: 0,
  operatingRevenue: 0,
  operatingExpenses: 0,
  operatingResult: 0,
  partnerDue: 0,
}

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      {
        title: "Admin Dashboard | Ottawa Multiservices Group",
      },
      {
        name: "robots",
        content: "noindex, nofollow",
      },
    ],
  }),
  component: AdminDashboardPage,
})

function AdminDashboardPage() {
  const navigate = useNavigate()

  const [admin, setAdmin] = useState<AdminProfile | null>(null)

  const [dashboardData, setDashboardData] =
    useState<DashboardData>(initialDashboardData)

  const [visitDays, setVisitDays] = useState<VisitTotal[]>([])
  const [recentQuotes, setRecentQuotes] = useState<RecentQuote[]>([])
  const [statusSummary, setStatusSummary] = useState<StatusSummary[]>([])
  const [popularServices, setPopularServices] = useState<PopularService[]>([])

  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [errorMessage, setErrorMessage] = useState("")

  useEffect(() => {
    let isMounted = true

    async function loadPage() {
      try {
        setErrorMessage("")

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !user) {
          await navigate({
            to: "/admin/login",
          })

          return
        }

        const { data: adminProfile, error: adminError } = await supabase
          .from("admin_users")
          .select("id, full_name, role, is_active")
          .eq("id", user.id)
          .eq("is_active", true)
          .maybeSingle()

        if (adminError || !adminProfile) {
          console.error("Admin profile error:", adminError)

          await supabase.auth.signOut()

          await navigate({
            to: "/admin/login",
          })

          return
        }

        if (!isMounted) {
          return
        }

        setAdmin(adminProfile as AdminProfile)

        await loadDashboardData(isMounted)
      } catch (error) {
        console.error("Dashboard page loading error:", error)

        if (isMounted) {
          setErrorMessage(
            "The dashboard could not be loaded. Please refresh the page.",
          )
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    void loadPage()

    return () => {
      isMounted = false
    }
  }, [navigate])

  async function loadDashboardData(componentIsMounted = true) {
    const errors: string[] = []
    // The optional counter must never prevent other dashboard data from loading.
    try {
      const result = await supabase.from("omsg_daily_visits")
        .select("day,visits,limited").order("day", { ascending: false }).limit(16)
      if (componentIsMounted) setVisitDays(result.error ? [] : result.data ?? [])
    } catch {
      if (componentIsMounted) setVisitDays([])
    }

    try {
      const dashboardResult = await getDashboardStats()

      if (componentIsMounted) {
        setDashboardData((currentData) => ({
          ...currentData,
          totalQuotes: dashboardResult.stats.totalQuotes,
          totalCustomers: dashboardResult.stats.totalCustomers,
          activeQuotes: dashboardResult.stats.activeQuotes,
          completedQuotes: dashboardResult.stats.completedQuotes,
        }))

        setRecentQuotes(dashboardResult.recentQuotes)
        setStatusSummary(dashboardResult.statusSummary)
        setPopularServices(dashboardResult.popularServices)
      }
    } catch (error) {
      console.error("Dashboard statistics error:", error)

      errors.push(
        "Some dashboard statistics could not be loaded.",
      )
    }

    try {
      const [applicationsResult, partnersResult, inventoryResult, financeResult] = await Promise.all([
        supabase.from("partner_applications").select("application_type,review_status"),
        supabase.from("partners").select("status"),
        supabase.from("inventory_items").select("quantity,unit_cost,reorder_level,status"),
        supabase.from("finance_transactions").select("direction,classification,category,total,paid_by,is_void").eq("is_void",false),
      ])
      if (applicationsResult.error) throw applicationsResult.error
      if (partnersResult.error) throw partnersResult.error
      if (inventoryResult.error) throw inventoryResult.error
      if (financeResult.error) throw financeResult.error

      const applications = applicationsResult.data ?? []
      const partners = partnersResult.data ?? []
      const inventory = inventoryResult.data ?? []
      const finance = financeResult.data ?? []
      const operatingRevenue = finance.filter((x) => x.direction === "income").reduce((sum, x) => sum + Number(x.total || 0), 0)
      const operatingExpenses = finance.filter((x) => x.direction === "expense" && ["operating_expense","employee_contractor"].includes(x.classification)).reduce((sum, x) => sum + Number(x.total || 0), 0)
      const partnerDue = finance.filter((x) => x.direction === "expense" && ["Partner 1","Partner 2"].includes(x.paid_by ?? "")).reduce((sum, x) => sum + Number(x.total || 0), 0) + finance.filter((x) => x.direction === "funding" && x.category === "Partner advance").reduce((sum, x) => sum + Number(x.total || 0), 0) - finance.filter((x) => x.category === "Partner reimbursement").reduce((sum, x) => sum + Number(x.total || 0), 0)
      if (componentIsMounted) {
        setDashboardData((currentData) => ({
          ...currentData,
          partnerApplications: applications.length,
          newPartnerApplications: applications.filter((x) => x.review_status === "new").length,
          subcontractingOpportunities: applications.filter((x) => x.application_type === "subcontracting_client" && x.review_status !== "rejected").length,
          activePartners: partners.filter((x) => x.status === "active").length,
          inventoryItems: inventory.filter((x) => x.status === "active").length,
          lowStockItems: inventory.filter((x) => x.status === "active" && Number(x.quantity) <= Number(x.reorder_level)).length,
          inventoryValue: inventory.reduce((sum, x) => sum + Number(x.quantity || 0) * Number(x.unit_cost || 0), 0),
          operatingRevenue,
          operatingExpenses,
          operatingResult: operatingRevenue - operatingExpenses,
          partnerDue: Math.max(0, partnerDue),
        }))
      }
    } catch (error) {
      console.error("Business overview statistics error:", error)
      errors.push("Partner or inventory statistics could not be loaded.")
    }

    if (componentIsMounted) {
      setErrorMessage(errors.join(" "))
    }
  }

  async function handleRefresh() {
    try {
      setIsRefreshing(true)
      setErrorMessage("")

      await loadDashboardData(true)
    } finally {
      setIsRefreshing(false)
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut()

    await navigate({
      to: "/admin/login",
    })
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-300 border-t-emerald-600" />

          <p className="mt-4 text-sm text-slate-600">
            Loading administration dashboard...
          </p>
        </div>
      </div>
    )
  }

  if (!admin) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700"
      >
        {errorMessage || "The administrator profile could not be loaded."}
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${admin.full_name}. Here is an overview of your business activity.`}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  isRefreshing ? "animate-spin" : ""
                }`}
              />

              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        }
      />

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800"
        >
          <p className="font-semibold">
            Some dashboard information is unavailable.
          </p>

          <p className="mt-1">{errorMessage}</p>
        </div>
      ) : null}

      <DashboardStatsCards
        stats={{
          totalQuotes: dashboardData.totalQuotes,
          totalCustomers: dashboardData.totalCustomers,
          activeQuotes: dashboardData.activeQuotes,
          completedQuotes: dashboardData.completedQuotes,
        }}
      />

      <VisitOverview rows={visitDays} />

      <section><h2 className="mb-3 text-lg font-bold text-slate-950">Financial snapshot</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><MoneyOverview label="Operating revenue" value={dashboardData.operatingRevenue}/><MoneyOverview label="Operating expenses" value={dashboardData.operatingExpenses}/><MoneyOverview label="Operating result" value={dashboardData.operatingResult}/><MoneyOverview label="Due to partners" value={dashboardData.partnerDue}/></div></section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RecentQuotes quotes={recentQuotes} />
        </div>

        <aside className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-950">
            Business overview
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Additional activity in your CRM.
          </p>

          <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Partner applications
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Applications received from potential partners.
                </p>
              </div>

              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <Handshake className="h-5 w-5" />
              </div>
            </div>

            <p className="mt-5 text-3xl font-bold text-slate-950">
              {dashboardData.partnerApplications}
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <OverviewMetric icon={<BriefcaseBusiness className="h-4 w-4" />} label="Active partners" value={dashboardData.activePartners} note={`${dashboardData.newPartnerApplications} new application(s)`} />
            <OverviewMetric icon={<Handshake className="h-4 w-4" />} label="Subcontracting opportunities" value={dashboardData.subcontractingOpportunities} note="Open/contacted opportunities" />
            <OverviewMetric icon={<Boxes className="h-4 w-4" />} label="Inventory" value={dashboardData.inventoryItems} note={`Stock value ${new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD"}).format(dashboardData.inventoryValue)}`} />
            <OverviewMetric icon={<AlertTriangle className="h-4 w-4" />} label="Low stock alerts" value={dashboardData.lowStockItems} note="At or below reorder level" />
          </div>
        </aside>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <StatusChart statuses={statusSummary} />

        <PopularServices services={popularServices} />
      </section>
    </div>
  )
}

function calculateActivePercentage(
  activeQuotes: number,
  totalQuotes: number,
) {
  if (totalQuotes === 0) {
    return 0
  }

  return Math.round((activeQuotes / totalQuotes) * 100)
}
function OverviewMetric({icon,label,value,note}:{icon:React.ReactNode;label:string;value:number;note:string}) {
  return <div className="rounded-xl border border-slate-200 p-4"><div className="flex items-center gap-2 text-emerald-700">{icon}<p className="text-sm font-semibold text-slate-900">{label}</p></div><p className="mt-3 text-2xl font-bold text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></div>
}

function MoneyOverview({label,value}:{label:string;value:number}){return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm font-medium text-slate-500">{label}</p><p className={`mt-2 text-2xl font-bold ${value<0?"text-red-700":"text-slate-950"}`}>{new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD"}).format(value)}</p></article>}

function VisitOverview({ rows }: { rows: VisitTotal[] }) {
  const fr = useLanguage().language === "fr"
  const summary = visitSummary(rows)
  const labels = fr
    ? ["Aujourd’hui", "Hier", "7 derniers jours complets", "7 jours précédents"]
    : ["Today", "Yesterday", "Last 7 complete days", "Previous 7 days"]
  return (
    <section aria-labelledby="visit-count-title" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-i18n-ignore="true">
      <h2 id="visit-count-title" className="text-lg font-bold text-slate-950">
        {fr ? "Visites actives du site" : "Active website visits"}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {fr ? "Heure d’Ottawa. Une visite commence après accord et interaction. Une nouvelle visite est comptée après 30 minutes d’inactivité."
          : "Ottawa time. A visit starts with consent and interaction. A new visit is counted after 30 minutes of inactivity."}
      </p>
      {summary ? <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map((v,i) => (
          <div className="rounded-xl bg-slate-50 p-4" key={i}>
            <dt className="text-sm font-medium text-slate-600">{labels[i]}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-emerald-800">
              {v.total === null ? "—" : v.total}
              {v.total !== null && v.partial && <span className="block text-xs font-normal text-slate-600">{fr ? "Période partielle" : "Partial period"}</span>}
              {v.limited && <span className="block text-xs font-medium text-amber-800">{fr ? "Limite de comptage atteinte" : "Counting limit reached"}</span>}
            </dd>
          </div>
        ))}
      </dl> : <p className="mt-3 text-sm" role="status">{fr ? "Mesure indisponible." : "Measurement unavailable."}</p>}
      <p className="mt-3 text-xs text-slate-600">
        {fr ? "Les administrateurs, les tests identifiés et les robots détectés sont exclus. Le tiret indique une période antérieure à la mesure."
          : "Excludes administrators, marked tests and detected bots. A dash means the period predates measurement."}
      </p>
    </section>
  )
}
