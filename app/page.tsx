'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { listSchedules, getScheduleLogs, pauseSchedule, resumeSchedule, cronToHuman, triggerScheduleNow } from '@/lib/scheduler'
import type { Schedule, ExecutionLog } from '@/lib/scheduler'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Loader2, ChevronDown, ChevronUp, Search, Plus, Minus, Trash2, Edit, Send, Bell, X, Check, Clock, AlertTriangle, ShieldAlert, Play, Pause, RefreshCw, Users, ShoppingCart, MessageSquare, ChefHat, UtensilsCrossed, Package, CalendarDays, Settings, Home, Vote, Menu, LogOut, Crown, User, ArrowRight, Sparkles, Timer, Flame, Mail, CheckCircle2, XCircle, Info, TrendingUp, Archive, RotateCcw } from 'lucide-react'

// ============================================================================
// CONSTANTS
// ============================================================================
const RECIPE_AGENT_ID = '69a06d9bbcb77182bbad658b'
const PANTRY_ALERT_AGENT_ID = '69a06d9bbcb77182bbad658d'
const MEMBER_INVITE_AGENT_ID = '69a06dae065e1e60f38a343e'
const SCHEDULE_ID_INITIAL = '69a06dae25d4d77f732e6803'

// ============================================================================
// TYPES
// ============================================================================
interface PantryItem {
  id: string; name: string; quantity: number; unit: string
  category: string; expiryDate: string; addedDate: string
}
interface RecipeIngredient { name: string; fromPantry: boolean; quantity: string }
interface Recipe {
  name: string; description: string; cookingTime: string; difficulty: string
  ingredientMatchPercent: number; ingredients: RecipeIngredient[]
  steps: string[]; cuisineType: string
}
interface PantryAlert {
  itemName: string; alertType: string; priority: string
  message: string; recommendedAction: string; daysUntilExpiry: string
}
interface AlertSummary { totalAlerts: number; highPriority: number; mediumPriority: number; lowPriority: number }
interface PollOption { id: string; text: string; votes: number }
interface Poll {
  id: string; question: string; options: PollOption[]; deadline: string
  createdBy: string; active: boolean; votedBy: string[]
}
interface ChatMessage { id: string; sender: string; text: string; timestamp: string; avatar: string }
interface ShoppingItem { id: string; name: string; category: string; completed: boolean }
interface FamilyMember { id: string; name: string; email: string; role: string; joinDate: string }
interface InviteResult {
  emailSent: boolean; recipientEmail: string; subject: string
  emailBody: string; confirmationMessage: string
}
type PageId = 'landing' | 'dashboard' | 'pantry' | 'recipes' | 'polls' | 'chat' | 'shopping' | 'members' | 'schedule'

// ============================================================================
// ERROR BOUNDARY
// ============================================================================
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm">Try again</button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ============================================================================
// HELPERS
// ============================================================================
function genId() { return Math.random().toString(36).substring(2, 15) }

function daysUntil(dateStr: string): number {
  if (!dateStr) return 999
  const now = new Date(); const target = new Date(dateStr)
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
}

function fmtDate(dateStr: string): string {
  if (!dateStr) return 'N/A'
  try { return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return dateStr }
}

function fmtTime(dateStr: string): string {
  if (!dateStr) return ''
  try { return new Date(dateStr).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{fmtInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{fmtInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{fmtInline(line)}</p>
      })}
    </div>
  )
}

function fmtInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part)
}

const CATEGORIES = ['Produce', 'Dairy', 'Meat', 'Grains', 'Spices', 'Beverages', 'Frozen', 'Canned', 'Snacks', 'Other']
const UNITS = ['pcs', 'lbs', 'oz', 'kg', 'g', 'liters', 'ml', 'cups', 'tbsp', 'tsp', 'dozen', 'bunches', 'cans', 'bags', 'boxes']

// ============================================================================
// SAMPLE DATA
// ============================================================================
const SAMPLE_PANTRY: PantryItem[] = [
  { id: '1', name: 'Chicken Breast', quantity: 4, unit: 'lbs', category: 'Meat', expiryDate: '2026-03-02', addedDate: '2026-02-24' },
  { id: '2', name: 'Whole Milk', quantity: 1, unit: 'liters', category: 'Dairy', expiryDate: '2026-03-01', addedDate: '2026-02-22' },
  { id: '3', name: 'Brown Rice', quantity: 3, unit: 'lbs', category: 'Grains', expiryDate: '2026-08-15', addedDate: '2026-02-10' },
  { id: '4', name: 'Spinach', quantity: 2, unit: 'bunches', category: 'Produce', expiryDate: '2026-02-28', addedDate: '2026-02-25' },
  { id: '5', name: 'Cheddar Cheese', quantity: 1, unit: 'lbs', category: 'Dairy', expiryDate: '2026-03-10', addedDate: '2026-02-20' },
  { id: '6', name: 'Tomatoes', quantity: 6, unit: 'pcs', category: 'Produce', expiryDate: '2026-03-03', addedDate: '2026-02-24' },
  { id: '7', name: 'Garlic', quantity: 3, unit: 'pcs', category: 'Produce', expiryDate: '2026-03-20', addedDate: '2026-02-15' },
  { id: '8', name: 'Olive Oil', quantity: 1, unit: 'liters', category: 'Other', expiryDate: '2026-12-01', addedDate: '2026-01-05' },
  { id: '9', name: 'Eggs', quantity: 1, unit: 'dozen', category: 'Dairy', expiryDate: '2026-03-05', addedDate: '2026-02-22' },
  { id: '10', name: 'Black Beans', quantity: 4, unit: 'cans', category: 'Canned', expiryDate: '2027-06-01', addedDate: '2026-02-01' },
]

const SAMPLE_MEMBERS: FamilyMember[] = [
  { id: '1', name: 'Alex Thompson', email: 'alex@family.com', role: 'Admin', joinDate: '2026-01-15' },
  { id: '2', name: 'Jordan Thompson', email: 'jordan@family.com', role: 'Member', joinDate: '2026-01-15' },
  { id: '3', name: 'Sarah Thompson', email: 'sarah@family.com', role: 'Member', joinDate: '2026-02-01' },
]

const SAMPLE_POLLS: Poll[] = [
  {
    id: '1', question: 'What should we cook for Sunday dinner?', deadline: '2026-03-02',
    createdBy: 'Alex', active: true, votedBy: [],
    options: [
      { id: 'o1', text: 'Roasted Chicken with Vegetables', votes: 2 },
      { id: 'o2', text: 'Pasta Carbonara', votes: 1 },
      { id: 'o3', text: 'Grilled Salmon', votes: 0 },
      { id: 'o4', text: 'Homemade Pizza', votes: 3 },
    ],
  },
]

const SAMPLE_CHAT: ChatMessage[] = [
  { id: '1', sender: 'Mom', text: 'Can someone pick up milk on the way home?', timestamp: '2026-02-26T09:30:00', avatar: 'M' },
  { id: '2', sender: 'Dad', text: 'I can stop by the store after work.', timestamp: '2026-02-26T09:45:00', avatar: 'D' },
  { id: '3', sender: 'Sarah', text: 'We also need more eggs. Added to the shopping list!', timestamp: '2026-02-26T10:15:00', avatar: 'S' },
  { id: '4', sender: 'Jake', text: 'Can we make tacos tonight? I saw we have ground beef.', timestamp: '2026-02-26T11:00:00', avatar: 'J' },
  { id: '5', sender: 'Mom', text: 'Great idea! Let me check if we have tortillas.', timestamp: '2026-02-26T11:05:00', avatar: 'M' },
]

const SAMPLE_SHOPPING: ShoppingItem[] = [
  { id: '1', name: 'Tortillas', category: 'Grains', completed: false },
  { id: '2', name: 'Sour Cream', category: 'Dairy', completed: false },
  { id: '3', name: 'Avocado', category: 'Produce', completed: false },
  { id: '4', name: 'Butter', category: 'Dairy', completed: true },
  { id: '5', name: 'Bread', category: 'Grains', completed: false },
]

// ============================================================================
// MAIN PAGE
// ============================================================================
export default function Page() {
  // ── Core State ─────────────────────────────────────────────────────────────
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [currentPage, setCurrentPage] = useState<PageId>('dashboard')
  const [role, setRole] = useState<'admin' | 'member'>('admin')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sampleMode, setSampleMode] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // ── Notification State ─────────────────────────────────────────────────────
  const [notifOpen, setNotifOpen] = useState(false)
  const [alerts, setAlerts] = useState<PantryAlert[]>([])
  const [alertSummary, setAlertSummary] = useState<AlertSummary>({ totalAlerts: 0, highPriority: 0, mediumPriority: 0, lowPriority: 0 })
  const [alertsLoading, setAlertsLoading] = useState(false)
  const [alertsError, setAlertsError] = useState('')
  const [alertsRead, setAlertsRead] = useState<string[]>([])

  // ── Pantry State ───────────────────────────────────────────────────────────
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([])
  const [pantrySearch, setPantrySearch] = useState('')
  const [pantryCategory, setPantryCategory] = useState('All')
  const [pantrySort, setPantrySort] = useState('name')
  const [editItem, setEditItem] = useState<PantryItem | null>(null)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [itemForm, setItemForm] = useState({ name: '', quantity: 1, unit: 'pcs', category: 'Other', expiryDate: '' })

  // ── Recipe State ───────────────────────────────────────────────────────────
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [recipesLoading, setRecipesLoading] = useState(false)
  const [recipesError, setRecipesError] = useState('')
  const [expandedRecipe, setExpandedRecipe] = useState<string | null>(null)
  const [dietaryFilter, setDietaryFilter] = useState<string[]>([])

  // ── Polls State ────────────────────────────────────────────────────────────
  const [polls, setPolls] = useState<Poll[]>([])
  const [pollForm, setPollForm] = useState({ question: '', options: ['', ''], deadline: '' })
  const [pollFormOpen, setPollFormOpen] = useState(false)

  // ── Chat State ─────────────────────────────────────────────────────────────
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const chatEndRef = useRef<HTMLDivElement>(null)

  // ── Shopping State ─────────────────────────────────────────────────────────
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([])
  const [shoppingInput, setShoppingInput] = useState('')
  const [shoppingCategory, setShoppingCategory] = useState('Other')

  // ── Members State ──────────────────────────────────────────────────────────
  const [members, setMembers] = useState<FamilyMember[]>([])
  const [inviteForm, setInviteForm] = useState({ email: '', name: '' })
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null)
  const [inviteError, setInviteError] = useState('')
  const [pendingInvites, setPendingInvites] = useState<{ email: string; sentAt: string }[]>([])

  // ── Schedule State ─────────────────────────────────────────────────────────
  const [scheduleId, setScheduleId] = useState(SCHEDULE_ID_INITIAL)
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [scheduleLogs, setScheduleLogs] = useState<ExecutionLog[]>([])
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [scheduleError, setScheduleError] = useState('')
  const [scheduleActionMsg, setScheduleActionMsg] = useState('')

  // ── Status Messages ────────────────────────────────────────────────────────
  const [statusMsg, setStatusMsg] = useState('')

  // ── LocalStorage Persistence ───────────────────────────────────────────────
  useEffect(() => {
    try {
      const s1 = localStorage.getItem('ptp_pantry'); if (s1) setPantryItems(JSON.parse(s1))
      const s2 = localStorage.getItem('ptp_polls'); if (s2) setPolls(JSON.parse(s2))
      const s3 = localStorage.getItem('ptp_chat'); if (s3) setChatMessages(JSON.parse(s3))
      const s4 = localStorage.getItem('ptp_shopping'); if (s4) setShoppingItems(JSON.parse(s4))
      const s5 = localStorage.getItem('ptp_members'); if (s5) setMembers(JSON.parse(s5))
      const s6 = localStorage.getItem('ptp_invites'); if (s6) setPendingInvites(JSON.parse(s6))
    } catch { /* ignore parse errors */ }
  }, [])

  useEffect(() => { try { localStorage.setItem('ptp_pantry', JSON.stringify(pantryItems)) } catch {} }, [pantryItems])
  useEffect(() => { try { localStorage.setItem('ptp_polls', JSON.stringify(polls)) } catch {} }, [polls])
  useEffect(() => { try { localStorage.setItem('ptp_chat', JSON.stringify(chatMessages)) } catch {} }, [chatMessages])
  useEffect(() => { try { localStorage.setItem('ptp_shopping', JSON.stringify(shoppingItems)) } catch {} }, [shoppingItems])
  useEffect(() => { try { localStorage.setItem('ptp_members', JSON.stringify(members)) } catch {} }, [members])
  useEffect(() => { try { localStorage.setItem('ptp_invites', JSON.stringify(pendingInvites)) } catch {} }, [pendingInvites])

  // ── Sample Data Toggle ─────────────────────────────────────────────────────
  useEffect(() => {
    if (sampleMode) {
      if (pantryItems.length === 0) setPantryItems(SAMPLE_PANTRY)
      if (polls.length === 0) setPolls(SAMPLE_POLLS)
      if (chatMessages.length === 0) setChatMessages(SAMPLE_CHAT)
      if (shoppingItems.length === 0) setShoppingItems(SAMPLE_SHOPPING)
      if (members.length === 0) setMembers(SAMPLE_MEMBERS)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sampleMode])

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [chatMessages])

  // ── Format Pantry for Agent ────────────────────────────────────────────────
  const formatPantryForAgent = useCallback(() => {
    if (pantryItems.length === 0) return 'The pantry is currently empty.'
    return pantryItems.map(i => `${i.name} (${i.quantity} ${i.unit}, ${i.category}, expires ${i.expiryDate || 'N/A'})`).join(', ')
  }, [pantryItems])

  // ── Agent: Recipe Suggestion ───────────────────────────────────────────────
  const handleSuggestRecipes = async () => {
    if (pantryItems.length === 0) { setRecipesError('Add items to your pantry first.'); return }
    setRecipesLoading(true); setRecipesError(''); setActiveAgentId(RECIPE_AGENT_ID)
    try {
      const msg = `Here are my pantry items: ${formatPantryForAgent()}${dietaryFilter.length > 0 ? `. Dietary preferences: ${dietaryFilter.join(', ')}` : ''}`
      const result = await callAIAgent(msg, RECIPE_AGENT_ID)
      if (result.success) {
        let data = result?.response?.result
        if (typeof data === 'string') { try { data = JSON.parse(data) } catch {} }
        const list = Array.isArray(data?.recipes) ? data.recipes : []
        setRecipes(list)
        if (list.length === 0) setRecipesError('No recipes found. Try adding more pantry items.')
      } else { setRecipesError(result?.error || 'Failed to get recipes.') }
    } catch { setRecipesError('Network error. Please try again.') }
    setRecipesLoading(false); setActiveAgentId(null)
  }

  // ── Agent: Pantry Alerts ───────────────────────────────────────────────────
  const handleCheckAlerts = async () => {
    if (pantryItems.length === 0) { setAlertsError('No pantry items to check.'); return }
    setAlertsLoading(true); setAlertsError(''); setActiveAgentId(PANTRY_ALERT_AGENT_ID)
    try {
      const msg = `Check pantry alerts for these items: ${formatPantryForAgent()}`
      const result = await callAIAgent(msg, PANTRY_ALERT_AGENT_ID)
      if (result.success) {
        let data = result?.response?.result
        if (typeof data === 'string') { try { data = JSON.parse(data) } catch {} }
        const list = Array.isArray(data?.alerts) ? data.alerts : []
        const sum = data?.summary || { totalAlerts: list.length, highPriority: 0, mediumPriority: 0, lowPriority: 0 }
        setAlerts(list); setAlertSummary(sum); setAlertsRead([])
      } else { setAlertsError(result?.error || 'Failed to check alerts.') }
    } catch { setAlertsError('Network error.') }
    setAlertsLoading(false); setActiveAgentId(null)
  }

  // ── Agent: Send Invite ─────────────────────────────────────────────────────
  const handleSendInvite = async () => {
    if (!inviteForm.email) { setInviteError('Enter an email address.'); return }
    setInviteLoading(true); setInviteError(''); setInviteResult(null); setActiveAgentId(MEMBER_INVITE_AGENT_ID)
    try {
      const msg = `Send an invitation email to ${inviteForm.email} for the household 'Thompson Family Kitchen'.${inviteForm.name ? ` The recipient's name is ${inviteForm.name}.` : ''}`
      const result = await callAIAgent(msg, MEMBER_INVITE_AGENT_ID)
      if (result.success) {
        let data = result?.response?.result
        if (typeof data === 'string') { try { data = JSON.parse(data) } catch {} }
        const inv: InviteResult = {
          emailSent: data?.emailSent ?? false,
          recipientEmail: data?.recipientEmail ?? inviteForm.email,
          subject: data?.subject ?? '',
          emailBody: data?.emailBody ?? '',
          confirmationMessage: data?.confirmationMessage ?? 'Invitation processed.',
        }
        setInviteResult(inv)
        if (inv.emailSent) {
          setPendingInvites(prev => [...prev, { email: inviteForm.email, sentAt: new Date().toISOString() }])
          setInviteForm({ email: '', name: '' })
        }
      } else { setInviteError(result?.error || 'Failed to send invitation.') }
    } catch { setInviteError('Network error.') }
    setInviteLoading(false); setActiveAgentId(null)
  }

  // ── Schedule Management ────────────────────────────────────────────────────
  const loadScheduleData = useCallback(async () => {
    setScheduleLoading(true); setScheduleError('')
    try {
      const listResult = await listSchedules()
      if (listResult.success) {
        const found = listResult.schedules.find(s => s.id === scheduleId)
        if (found) { setSchedule(found) }
        else {
          const alertSch = listResult.schedules.find(s => s.agent_id === PANTRY_ALERT_AGENT_ID)
          if (alertSch) { setSchedule(alertSch); setScheduleId(alertSch.id) }
        }
      }
      const logsResult = await getScheduleLogs(scheduleId, { limit: 10 })
      if (logsResult.success) setScheduleLogs(Array.isArray(logsResult.executions) ? logsResult.executions : [])
    } catch { setScheduleError('Failed to load schedule data.') }
    setScheduleLoading(false)
  }, [scheduleId])

  const handleToggleSchedule = async () => {
    if (!scheduleId) return
    setScheduleLoading(true); setScheduleActionMsg('')
    try {
      if (schedule?.is_active) {
        await pauseSchedule(scheduleId); setScheduleActionMsg('Schedule paused.')
      } else {
        await resumeSchedule(scheduleId); setScheduleActionMsg('Schedule activated.')
      }
      await loadScheduleData()
    } catch { setScheduleError('Failed to toggle schedule.') }
    setScheduleLoading(false)
  }

  const handleTriggerNow = async () => {
    if (!scheduleId) return
    setScheduleLoading(true); setScheduleActionMsg('')
    try {
      const res = await triggerScheduleNow(scheduleId)
      setScheduleActionMsg(res.success ? 'Schedule triggered. Results will appear shortly.' : (res.error || 'Failed to trigger.'))
      await loadScheduleData()
    } catch { setScheduleActionMsg('Failed to trigger schedule.') }
    setScheduleLoading(false)
  }

  useEffect(() => {
    if (isLoggedIn && currentPage === 'schedule') { loadScheduleData() }
  }, [isLoggedIn, currentPage, loadScheduleData])

  // ── Pantry CRUD ────────────────────────────────────────────────────────────
  const handleAddItem = () => {
    if (!itemForm.name.trim()) return
    setPantryItems(prev => [...prev, {
      id: genId(), name: itemForm.name.trim(), quantity: itemForm.quantity,
      unit: itemForm.unit, category: itemForm.category,
      expiryDate: itemForm.expiryDate, addedDate: new Date().toISOString().split('T')[0],
    }])
    setItemForm({ name: '', quantity: 1, unit: 'pcs', category: 'Other', expiryDate: '' })
    setAddModalOpen(false); showStatus('Item added to pantry.')
  }

  const handleUpdateItem = () => {
    if (!editItem) return
    setPantryItems(prev => prev.map(i => i.id === editItem.id ? editItem : i))
    setEditItem(null); showStatus('Item updated.')
  }

  const handleDeleteItem = (id: string) => {
    setPantryItems(prev => prev.filter(i => i.id !== id)); showStatus('Item removed.')
  }

  const handleQtyChange = (id: string, delta: number) => {
    setPantryItems(prev => prev.map(i => i.id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i))
  }

  const showStatus = (msg: string) => { setStatusMsg(msg); setTimeout(() => setStatusMsg(''), 3000) }

  // ── Filtered/Sorted Pantry ─────────────────────────────────────────────────
  const filteredPantry = pantryItems
    .filter(i => {
      if (pantrySearch && !i.name.toLowerCase().includes(pantrySearch.toLowerCase())) return false
      if (pantryCategory !== 'All' && i.category !== pantryCategory) return false
      return true
    })
    .sort((a, b) => {
      if (pantrySort === 'name') return a.name.localeCompare(b.name)
      if (pantrySort === 'expiry') return daysUntil(a.expiryDate) - daysUntil(b.expiryDate)
      if (pantrySort === 'category') return a.category.localeCompare(b.category)
      return 0
    })

  // ── Chat ───────────────────────────────────────────────────────────────────
  const handleSendChat = () => {
    if (!chatInput.trim()) return
    setChatMessages(prev => [...prev, { id: genId(), sender: 'You', text: chatInput.trim(), timestamp: new Date().toISOString(), avatar: 'Y' }])
    setChatInput('')
  }

  // ── Shopping ───────────────────────────────────────────────────────────────
  const handleAddShopping = () => {
    if (!shoppingInput.trim()) return
    setShoppingItems(prev => [...prev, { id: genId(), name: shoppingInput.trim(), category: shoppingCategory, completed: false }])
    setShoppingInput('')
  }

  // ── Polls ──────────────────────────────────────────────────────────────────
  const handleCreatePoll = () => {
    const validOpts = pollForm.options.filter(o => o.trim())
    if (!pollForm.question.trim() || validOpts.length < 2) return
    setPolls(prev => [...prev, {
      id: genId(), question: pollForm.question.trim(),
      options: validOpts.map(o => ({ id: genId(), text: o.trim(), votes: 0 })),
      deadline: pollForm.deadline, createdBy: 'You', active: true, votedBy: [],
    }])
    setPollForm({ question: '', options: ['', ''], deadline: '' }); setPollFormOpen(false)
  }

  const handleVote = (pollId: string, optionId: string) => {
    setPolls(prev => prev.map(p => {
      if (p.id === pollId && !p.votedBy.includes('You')) {
        return { ...p, votedBy: [...p.votedBy, 'You'], options: p.options.map(o => o.id === optionId ? { ...o, votes: o.votes + 1 } : o) }
      }
      return p
    }))
  }

  // ── Computed ───────────────────────────────────────────────────────────────
  const expiringCount = pantryItems.filter(i => { const d = daysUntil(i.expiryDate); return d <= 3 && d >= 0 }).length
  const lowStockCount = pantryItems.filter(i => i.quantity <= 1).length
  const unreadAlertCount = alerts.filter(a => !alertsRead.includes(a.itemName)).length

  const navItems: { id: PageId; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home className="h-4 w-4" /> },
    { id: 'pantry', label: 'Pantry', icon: <Package className="h-4 w-4" /> },
    { id: 'recipes', label: 'Recipes', icon: <ChefHat className="h-4 w-4" /> },
    { id: 'polls', label: 'Polls', icon: <Vote className="h-4 w-4" /> },
    { id: 'chat', label: 'Family Chat', icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'shopping', label: 'Shopping List', icon: <ShoppingCart className="h-4 w-4" /> },
    { id: 'members', label: 'Members', icon: <Users className="h-4 w-4" />, adminOnly: true },
    { id: 'schedule', label: 'Schedule', icon: <CalendarDays className="h-4 w-4" />, adminOnly: true },
  ]

  const SENDER_BG: Record<string, string> = { 'You': 'bg-accent', 'Mom': 'bg-chart-1', 'Dad': 'bg-chart-3', 'Sarah': 'bg-chart-4', 'Jake': 'bg-chart-5' }

  // ==========================================================================
  // LANDING PAGE
  // ==========================================================================
  if (!isLoggedIn) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-background text-foreground">
          <div className="relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-background via-background to-secondary opacity-90" />
            <div className="relative max-w-6xl mx-auto px-4 py-8">
              <nav className="flex items-center justify-between mb-20">
                <div className="flex items-center gap-2">
                  <UtensilsCrossed className="h-7 w-7 text-accent" />
                  <span className="font-serif text-xl tracking-wide font-semibold">Pantry to Plate</span>
                </div>
                <Button onClick={() => setIsLoggedIn(true)} variant="outline" className="border-accent text-accent hover:bg-accent hover:text-accent-foreground">Get Started</Button>
              </nav>

              <div className="text-center max-w-3xl mx-auto mb-20">
                <Badge variant="secondary" className="mb-6 px-4 py-1 font-sans"><Sparkles className="h-3 w-3 mr-1" /> AI-Powered Kitchen Management</Badge>
                <h1 className="font-serif text-5xl md:text-6xl tracking-wide leading-tight mb-6">Your Pantry, <span className="text-accent">Perfected</span></h1>
                <p className="text-lg text-muted-foreground leading-relaxed mb-8 font-sans">Manage your family kitchen with intelligence. Track inventory, discover recipes from what you have, and never waste food again.</p>
                <Button onClick={() => setIsLoggedIn(true)} size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90 px-8 py-6 text-base font-sans">Get Started <ArrowRight className="ml-2 h-5 w-5" /></Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
                <Card className="bg-card/80 border-border hover:border-accent/50 transition-all duration-300">
                  <CardContent className="p-6 text-center">
                    <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center mx-auto mb-4"><Package className="h-6 w-6 text-accent" /></div>
                    <h3 className="font-serif text-lg tracking-wide mb-2">Smart Pantry</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed font-sans">Track every ingredient with expiry alerts and low stock notifications powered by AI.</p>
                  </CardContent>
                </Card>
                <Card className="bg-card/80 border-border hover:border-accent/50 transition-all duration-300">
                  <CardContent className="p-6 text-center">
                    <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center mx-auto mb-4"><ChefHat className="h-6 w-6 text-accent" /></div>
                    <h3 className="font-serif text-lg tracking-wide mb-2">AI Recipes</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed font-sans">Get personalized recipe suggestions based on what you already have in your pantry.</p>
                  </CardContent>
                </Card>
                <Card className="bg-card/80 border-border hover:border-accent/50 transition-all duration-300">
                  <CardContent className="p-6 text-center">
                    <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center mx-auto mb-4"><Users className="h-6 w-6 text-accent" /></div>
                    <h3 className="font-serif text-lg tracking-wide mb-2">Family Hub</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed font-sans">Coordinate meals, share shopping lists, and keep everyone in the loop with family chat.</p>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>

          <div className="max-w-4xl mx-auto px-4 pb-12">
            <Card className="bg-card border-border">
              <CardHeader><CardTitle className="font-serif text-base tracking-wide">Powered by AI Agents</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm font-sans">
                  <div className="flex items-start gap-2">
                    <ChefHat className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                    <div><p className="font-medium">Recipe Suggestion</p><p className="text-muted-foreground text-xs">Suggests meals from your pantry</p></div>
                  </div>
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                    <div><p className="font-medium">Pantry Alerts</p><p className="text-muted-foreground text-xs">Daily expiry & stock monitoring</p></div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Mail className="h-4 w-4 text-accent mt-0.5 shrink-0" />
                    <div><p className="font-medium">Member Invitation</p><p className="text-muted-foreground text-xs">Send family invites via Gmail</p></div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </ErrorBoundary>
    )
  }

  // ==========================================================================
  // MAIN APP
  // ==========================================================================
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* ── Sidebar ─────────────────────────────────────────────────────── */}
        <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-card border-r border-border transform transition-transform duration-300 md:relative md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="flex flex-col h-full">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-6 w-6 text-accent" />
                <span className="font-serif text-lg tracking-wide font-semibold">Pantry to Plate</span>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="md:hidden text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>
            <ScrollArea className="flex-1 py-2">
              <nav className="space-y-1 px-2">
                {navItems.filter(n => !n.adminOnly || role === 'admin').map(n => (
                  <button key={n.id} onClick={() => { setCurrentPage(n.id); setSidebarOpen(false) }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-sans transition-colors ${currentPage === n.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'}`}>
                    {n.icon}{n.label}
                  </button>
                ))}
              </nav>
            </ScrollArea>
            <div className="p-3 border-t border-border space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-sans">Sample Data</span>
                <Switch checked={sampleMode} onCheckedChange={setSampleMode} />
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {role === 'admin' ? <Crown className="h-3.5 w-3.5 text-accent" /> : <User className="h-3.5 w-3.5 text-muted-foreground" />}
                  <span className="text-xs text-muted-foreground font-sans">{role === 'admin' ? 'Admin' : 'Member'}</span>
                </div>
                <Switch checked={role === 'admin'} onCheckedChange={(c) => setRole(c ? 'admin' : 'member')} />
              </div>
              <button onClick={() => setIsLoggedIn(false)} className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors font-sans">
                <LogOut className="h-3.5 w-3.5" /> Back to Home
              </button>
            </div>
          </div>
        </aside>
        {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />}

        {/* ── Main Content ────────────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col min-h-screen overflow-hidden">
          {/* Header */}
          <header className="sticky top-0 z-20 bg-card/90 backdrop-blur-sm border-b border-border px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={() => setSidebarOpen(true)} className="md:hidden text-muted-foreground hover:text-foreground"><Menu className="h-5 w-5" /></button>
              <h1 className="font-serif text-lg tracking-wide capitalize">{navItems.find(n => n.id === currentPage)?.label || 'Dashboard'}</h1>
            </div>
            <div className="flex items-center gap-3">
              {statusMsg && <span className="text-xs text-accent font-sans">{statusMsg}</span>}
              {activeAgentId && <Badge variant="outline" className="text-xs border-accent text-accent animate-pulse"><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Agent Working</Badge>}
              <div className="relative">
                <button onClick={() => setNotifOpen(!notifOpen)} className="relative p-2 rounded-md hover:bg-secondary transition-colors">
                  <Bell className="h-5 w-5 text-muted-foreground" />
                  {unreadAlertCount > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-destructive text-destructive-foreground text-[10px] rounded-full flex items-center justify-center font-sans">{unreadAlertCount}</span>}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 top-12 w-80 bg-card border border-border rounded-lg shadow-2xl z-50">
                    <div className="p-3 border-b border-border flex items-center justify-between">
                      <span className="font-serif text-sm tracking-wide">Notifications</span>
                      <div className="flex items-center gap-2">
                        {alerts.length > 0 && <button onClick={() => setAlertsRead(alerts.map(a => a.itemName))} className="text-xs text-accent hover:underline font-sans">Mark all read</button>}
                        <Button size="sm" variant="ghost" onClick={() => { handleCheckAlerts() }} disabled={alertsLoading} className="h-7 text-xs">
                          {alertsLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                        </Button>
                      </div>
                    </div>
                    <ScrollArea className="max-h-72">
                      {alertsLoading && <div className="p-4 space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>}
                      {alertsError && <div className="p-4 text-center text-xs text-destructive font-sans">{alertsError}</div>}
                      {!alertsLoading && alerts.length === 0 && !alertsError && (
                        <div className="p-6 text-center">
                          <Bell className="h-8 w-8 text-muted-foreground mx-auto mb-2 opacity-50" />
                          <p className="text-xs text-muted-foreground font-sans">No alerts. Click refresh to check.</p>
                        </div>
                      )}
                      {alerts.map((alert, idx) => (
                        <div key={idx} className={`p-3 border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${alertsRead.includes(alert.itemName) ? 'opacity-60' : ''}`}>
                          <div className="flex items-start gap-2">
                            {alert.priority === 'high' ? <ShieldAlert className="h-4 w-4 text-destructive mt-0.5 shrink-0" /> : alert.priority === 'medium' ? <AlertTriangle className="h-4 w-4 text-chart-1 mt-0.5 shrink-0" /> : <Info className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium truncate font-sans">{alert.itemName}</span>
                                <Badge variant={alert.priority === 'high' ? 'destructive' : 'secondary'} className="text-[10px] shrink-0">{alert.alertType?.replace(/_/g, ' ')}</Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">{alert.message}</p>
                              <p className="text-[10px] text-accent mt-0.5 font-sans">{alert.recommendedAction?.replace(/_/g, ' ')}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </ScrollArea>
                  </div>
                )}
              </div>
              <Avatar className="h-8 w-8"><AvatarFallback className="bg-accent text-accent-foreground text-xs font-sans">AT</AvatarFallback></Avatar>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            {notifOpen && <div className="fixed inset-0 z-10" onClick={() => setNotifOpen(false)} />}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* DASHBOARD                                                     */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'dashboard' && (
              <div className="space-y-6 max-w-6xl mx-auto">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Total Items', value: pantryItems.length, icon: <Package className="h-8 w-8 text-accent opacity-60" /> },
                    { label: 'Expiring Soon', value: expiringCount, icon: <AlertTriangle className="h-8 w-8 text-chart-1 opacity-60" /> },
                    { label: 'Low Stock', value: lowStockCount, icon: <TrendingUp className="h-8 w-8 text-destructive opacity-60" /> },
                    { label: 'Members', value: members.length, icon: <Users className="h-8 w-8 text-accent opacity-60" /> },
                  ].map((stat, idx) => (
                    <Card key={idx} className="bg-card border-border hover:border-accent/30 transition-colors">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-xs text-muted-foreground font-sans">{stat.label}</p>
                            <p className="text-2xl font-serif font-semibold tracking-wide">{stat.value}</p>
                          </div>
                          {stat.icon}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Recent Alerts */}
                  <Card className="bg-card border-border">
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="font-serif text-base tracking-wide">Recent Alerts</CardTitle>
                        <Button size="sm" variant="outline" onClick={handleCheckAlerts} disabled={alertsLoading} className="h-8 text-xs font-sans">
                          {alertsLoading ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <RefreshCw className="h-3 w-3 mr-1" />} Check Alerts
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <ScrollArea className="h-52">
                        {alertsLoading && <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>}
                        {!alertsLoading && alerts.length === 0 && (
                          <div className="flex flex-col items-center justify-center h-40 text-center">
                            <Bell className="h-10 w-10 text-muted-foreground opacity-30 mb-2" />
                            <p className="text-sm text-muted-foreground font-sans">No alerts yet</p>
                            <p className="text-xs text-muted-foreground font-sans">Add pantry items and check for alerts</p>
                          </div>
                        )}
                        {alertsError && <p className="text-xs text-destructive text-center py-2 font-sans">{alertsError}</p>}
                        {alerts.slice(0, 5).map((alert, idx) => (
                          <div key={idx} className="flex items-start gap-2 py-2 border-b border-border last:border-0">
                            {alert.priority === 'high' ? <ShieldAlert className="h-4 w-4 text-destructive mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 text-chart-1 mt-0.5 shrink-0" />}
                            <div><p className="text-sm font-medium font-sans">{alert.itemName}</p><p className="text-xs text-muted-foreground font-sans">{alert.message}</p></div>
                          </div>
                        ))}
                      </ScrollArea>
                    </CardContent>
                  </Card>

                  {/* Quick Actions */}
                  <Card className="bg-card border-border">
                    <CardHeader className="pb-2"><CardTitle className="font-serif text-base tracking-wide">Quick Actions</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <Button onClick={() => { setCurrentPage('pantry'); setAddModalOpen(true) }} variant="outline" className="w-full justify-start gap-2 h-12 font-sans"><Plus className="h-4 w-4 text-accent" /> Add Pantry Item</Button>
                      <Button onClick={() => setCurrentPage('recipes')} variant="outline" className="w-full justify-start gap-2 h-12 font-sans"><ChefHat className="h-4 w-4 text-accent" /> Suggest Recipes</Button>
                      <Button onClick={() => setCurrentPage('polls')} variant="outline" className="w-full justify-start gap-2 h-12 font-sans"><Vote className="h-4 w-4 text-accent" /> Create a Poll</Button>
                      <Button onClick={() => setCurrentPage('shopping')} variant="outline" className="w-full justify-start gap-2 h-12 font-sans"><ShoppingCart className="h-4 w-4 text-accent" /> View Shopping List</Button>
                    </CardContent>
                  </Card>
                </div>

                {/* Agent Status */}
                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 mb-2"><Settings className="h-4 w-4 text-accent" /><span className="text-xs font-medium font-sans">AI Agents</span></div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-sans">
                      <div className="flex items-center gap-2"><div className={`w-2 h-2 rounded-full ${activeAgentId === RECIPE_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30'}`} /><span className="text-muted-foreground">Recipe Suggestion</span></div>
                      <div className="flex items-center gap-2"><div className={`w-2 h-2 rounded-full ${activeAgentId === PANTRY_ALERT_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30'}`} /><span className="text-muted-foreground">Pantry Alerts (Scheduled 8AM ET)</span></div>
                      <div className="flex items-center gap-2"><div className={`w-2 h-2 rounded-full ${activeAgentId === MEMBER_INVITE_AGENT_ID ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/30'}`} /><span className="text-muted-foreground">Member Invitation</span></div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* PANTRY                                                        */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'pantry' && (
              <div className="space-y-4 max-w-6xl mx-auto">
                <div className="flex flex-col md:flex-row gap-3 items-start md:items-center justify-between">
                  <div className="flex flex-1 gap-2 w-full md:w-auto">
                    <div className="relative flex-1 md:max-w-xs">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input placeholder="Search items..." value={pantrySearch} onChange={(e) => setPantrySearch(e.target.value)} className="pl-9 bg-card border-border font-sans" />
                    </div>
                    <Select value={pantryCategory} onValueChange={setPantryCategory}>
                      <SelectTrigger className="w-36 bg-card border-border font-sans"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="All">All Categories</SelectItem>
                        {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Select value={pantrySort} onValueChange={setPantrySort}>
                      <SelectTrigger className="w-32 bg-card border-border font-sans"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="name">By Name</SelectItem>
                        <SelectItem value="expiry">By Expiry</SelectItem>
                        <SelectItem value="category">By Category</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {role === 'admin' && <Button onClick={() => setAddModalOpen(true)} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans"><Plus className="h-4 w-4 mr-1" /> Add Item</Button>}
                </div>

                {filteredPantry.length === 0 ? (
                  <Card className="bg-card border-border">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <Package className="h-16 w-16 text-muted-foreground opacity-20 mb-4" />
                      <h3 className="font-serif text-lg tracking-wide mb-1">Your pantry is empty</h3>
                      <p className="text-sm text-muted-foreground font-sans mb-4">{pantrySearch ? 'No items match your search.' : 'Start by adding your first ingredient.'}</p>
                      {role === 'admin' && !pantrySearch && <Button onClick={() => setAddModalOpen(true)} variant="outline" className="font-sans"><Plus className="h-4 w-4 mr-1" /> Add First Item</Button>}
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredPantry.map(item => {
                      const dl = daysUntil(item.expiryDate)
                      const isExpiring = dl <= 3 && dl >= 0
                      const isExpired = dl < 0
                      return (
                        <Card key={item.id} className={`bg-card border-border hover:border-accent/30 transition-all duration-200 ${isExpired ? 'border-destructive/50' : isExpiring ? 'border-chart-1/50' : ''}`}>
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between mb-3">
                              <div className="min-w-0">
                                <h4 className="font-serif text-sm font-semibold tracking-wide truncate">{item.name}</h4>
                                <Badge variant="secondary" className="text-[10px] mt-1 font-sans">{item.category}</Badge>
                              </div>
                              {role === 'admin' && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button onClick={() => setEditItem({ ...item })} className="p-1 rounded hover:bg-secondary transition-colors"><Edit className="h-3.5 w-3.5 text-muted-foreground" /></button>
                                  <button onClick={() => handleDeleteItem(item.id)} className="p-1 rounded hover:bg-secondary transition-colors"><Trash2 className="h-3.5 w-3.5 text-destructive" /></button>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                {role === 'admin' && <button onClick={() => handleQtyChange(item.id, -1)} className="p-1 rounded bg-secondary hover:bg-muted transition-colors"><Minus className="h-3 w-3" /></button>}
                                <span className="text-lg font-semibold font-sans">{item.quantity}</span>
                                <span className="text-xs text-muted-foreground font-sans">{item.unit}</span>
                                {role === 'admin' && <button onClick={() => handleQtyChange(item.id, 1)} className="p-1 rounded bg-secondary hover:bg-muted transition-colors"><Plus className="h-3 w-3" /></button>}
                              </div>
                              {item.quantity <= 1 && <Badge variant="destructive" className="text-[10px] font-sans">Low</Badge>}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-sans">
                              <Clock className="h-3 w-3 text-muted-foreground" />
                              {isExpired ? <span className="text-destructive font-medium">Expired {Math.abs(dl)} days ago</span> : isExpiring ? <span className="text-chart-1 font-medium">{dl === 0 ? 'Expires today' : `${dl} day${dl > 1 ? 's' : ''} left`}</span> : <span className="text-muted-foreground">{item.expiryDate ? `Expires ${fmtDate(item.expiryDate)}` : 'No expiry set'}</span>}
                            </div>
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                )}

                {/* Add Modal */}
                <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
                  <DialogContent className="bg-card border-border">
                    <DialogHeader>
                      <DialogTitle className="font-serif tracking-wide">Add Pantry Item</DialogTitle>
                      <DialogDescription className="font-sans text-sm text-muted-foreground">Add a new ingredient to your pantry.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div><Label className="font-sans text-xs">Item Name *</Label><Input value={itemForm.name} onChange={(e) => setItemForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Chicken Breast" className="bg-background border-border mt-1 font-sans" /></div>
                      <div className="grid grid-cols-2 gap-3">
                        <div><Label className="font-sans text-xs">Quantity</Label><Input type="number" min={1} value={itemForm.quantity} onChange={(e) => setItemForm(p => ({ ...p, quantity: parseInt(e.target.value) || 1 }))} className="bg-background border-border mt-1 font-sans" /></div>
                        <div><Label className="font-sans text-xs">Unit</Label><Select value={itemForm.unit} onValueChange={(v) => setItemForm(p => ({ ...p, unit: v }))}><SelectTrigger className="bg-background border-border mt-1 font-sans"><SelectValue /></SelectTrigger><SelectContent>{UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent></Select></div>
                      </div>
                      <div><Label className="font-sans text-xs">Category</Label><Select value={itemForm.category} onValueChange={(v) => setItemForm(p => ({ ...p, category: v }))}><SelectTrigger className="bg-background border-border mt-1 font-sans"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
                      <div><Label className="font-sans text-xs">Expiry Date</Label><Input type="date" value={itemForm.expiryDate} onChange={(e) => setItemForm(p => ({ ...p, expiryDate: e.target.value }))} className="bg-background border-border mt-1 font-sans" /></div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setAddModalOpen(false)} className="font-sans">Cancel</Button>
                      <Button onClick={handleAddItem} disabled={!itemForm.name.trim()} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans">Add Item</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* Edit Modal */}
                <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) setEditItem(null) }}>
                  <DialogContent className="bg-card border-border">
                    <DialogHeader>
                      <DialogTitle className="font-serif tracking-wide">Edit Item</DialogTitle>
                      <DialogDescription className="font-sans text-sm text-muted-foreground">Update your pantry item.</DialogDescription>
                    </DialogHeader>
                    {editItem && (
                      <div className="space-y-4">
                        <div><Label className="font-sans text-xs">Item Name</Label><Input value={editItem.name} onChange={(e) => setEditItem(p => p ? { ...p, name: e.target.value } : null)} className="bg-background border-border mt-1 font-sans" /></div>
                        <div className="grid grid-cols-2 gap-3">
                          <div><Label className="font-sans text-xs">Quantity</Label><Input type="number" min={0} value={editItem.quantity} onChange={(e) => setEditItem(p => p ? { ...p, quantity: parseInt(e.target.value) || 0 } : null)} className="bg-background border-border mt-1 font-sans" /></div>
                          <div><Label className="font-sans text-xs">Unit</Label><Select value={editItem.unit} onValueChange={(v) => setEditItem(p => p ? { ...p, unit: v } : null)}><SelectTrigger className="bg-background border-border mt-1 font-sans"><SelectValue /></SelectTrigger><SelectContent>{UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent></Select></div>
                        </div>
                        <div><Label className="font-sans text-xs">Category</Label><Select value={editItem.category} onValueChange={(v) => setEditItem(p => p ? { ...p, category: v } : null)}><SelectTrigger className="bg-background border-border mt-1 font-sans"><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
                        <div><Label className="font-sans text-xs">Expiry Date</Label><Input type="date" value={editItem.expiryDate} onChange={(e) => setEditItem(p => p ? { ...p, expiryDate: e.target.value } : null)} className="bg-background border-border mt-1 font-sans" /></div>
                      </div>
                    )}
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setEditItem(null)} className="font-sans">Cancel</Button>
                      <Button onClick={handleUpdateItem} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans">Save Changes</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* RECIPES                                                       */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'recipes' && (
              <div className="space-y-6 max-w-6xl mx-auto">
                <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
                  <div>
                    <h2 className="font-serif text-xl tracking-wide">AI Recipe Suggestions</h2>
                    <p className="text-sm text-muted-foreground font-sans">Get recipes based on your {pantryItems.length} pantry item{pantryItems.length !== 1 ? 's' : ''}</p>
                  </div>
                  <Button onClick={handleSuggestRecipes} disabled={recipesLoading || pantryItems.length === 0} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans">
                    {recipesLoading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Generating...</> : <><Sparkles className="h-4 w-4 mr-2" /> Suggest Recipes</>}
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['Vegetarian', 'Vegan', 'Gluten-Free', 'Dairy-Free', 'Low-Carb', 'Quick Meals'].map(f => (
                    <Badge key={f} variant={dietaryFilter.includes(f) ? 'default' : 'secondary'}
                      className={`cursor-pointer transition-colors font-sans text-xs ${dietaryFilter.includes(f) ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}`}
                      onClick={() => setDietaryFilter(p => p.includes(f) ? p.filter(x => x !== f) : [...p, f])}>
                      {f}
                    </Badge>
                  ))}
                </div>

                {recipesError && (
                  <Card className="bg-card border-destructive/30">
                    <CardContent className="p-4 flex items-center gap-3 font-sans">
                      <XCircle className="h-5 w-5 text-destructive shrink-0" />
                      <div>
                        <p className="text-sm">{recipesError}</p>
                        {pantryItems.length === 0 && <Button size="sm" variant="link" onClick={() => setCurrentPage('pantry')} className="text-accent p-0 h-auto font-sans">Go to Pantry</Button>}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {recipesLoading && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Card key={i} className="bg-card border-border"><CardContent className="p-6 space-y-3"><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-full" /><div className="flex gap-2"><Skeleton className="h-6 w-20" /><Skeleton className="h-6 w-20" /></div><Skeleton className="h-20 w-full" /></CardContent></Card>
                    ))}
                  </div>
                )}

                {!recipesLoading && recipes.length === 0 && !recipesError && (
                  <Card className="bg-card border-border">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <ChefHat className="h-16 w-16 text-muted-foreground opacity-20 mb-4" />
                      <h3 className="font-serif text-lg tracking-wide mb-1">No recipes yet</h3>
                      <p className="text-sm text-muted-foreground font-sans text-center max-w-md">Click &quot;Suggest Recipes&quot; to get AI-powered suggestions from your pantry items.</p>
                    </CardContent>
                  </Card>
                )}

                {!recipesLoading && recipes.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {recipes.map((recipe, idx) => {
                      const isExp = expandedRecipe === (recipe.name || String(idx))
                      const ings = Array.isArray(recipe?.ingredients) ? recipe.ingredients : []
                      const stps = Array.isArray(recipe?.steps) ? recipe.steps : []
                      return (
                        <Card key={idx} className="bg-card border-border hover:border-accent/30 transition-all duration-200">
                          <CardContent className="p-5">
                            <div className="flex items-start justify-between mb-3">
                              <div className="min-w-0">
                                <h3 className="font-serif text-base font-semibold tracking-wide">{recipe.name || 'Untitled Recipe'}</h3>
                                {recipe.cuisineType && <Badge variant="secondary" className="text-[10px] mt-1 font-sans">{recipe.cuisineType}</Badge>}
                              </div>
                              {(recipe.ingredientMatchPercent ?? 0) > 0 && (
                                <div className="text-right shrink-0"><div className="text-xl font-semibold text-accent font-sans">{recipe.ingredientMatchPercent}%</div><div className="text-[10px] text-muted-foreground font-sans">match</div></div>
                              )}
                            </div>
                            {recipe.description && <p className="text-sm text-muted-foreground leading-relaxed mb-3 font-sans">{recipe.description}</p>}
                            <div className="flex flex-wrap gap-2 mb-3">
                              {recipe.cookingTime && <Badge variant="outline" className="text-[10px] font-sans gap-1"><Timer className="h-3 w-3" />{recipe.cookingTime}</Badge>}
                              {recipe.difficulty && <Badge variant="outline" className={`text-[10px] font-sans gap-1 ${recipe.difficulty?.toLowerCase() === 'easy' ? 'border-green-700 text-green-400' : recipe.difficulty?.toLowerCase() === 'hard' ? 'border-red-700 text-red-400' : 'border-chart-1 text-chart-1'}`}><Flame className="h-3 w-3" />{recipe.difficulty}</Badge>}
                            </div>
                            <button onClick={() => setExpandedRecipe(isExp ? null : (recipe.name || String(idx)))} className="flex items-center gap-1 text-xs text-accent hover:underline font-sans">
                              {isExp ? <><ChevronUp className="h-3 w-3" /> Hide details</> : <><ChevronDown className="h-3 w-3" /> Show ingredients & steps</>}
                            </button>
                            {isExp && (
                              <div className="mt-4 space-y-4">
                                {ings.length > 0 && (
                                  <div>
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 font-sans">Ingredients</h4>
                                    <div className="space-y-1">
                                      {ings.map((ing, j) => (
                                        <div key={j} className="flex items-center gap-2 text-sm font-sans">
                                          {ing.fromPantry ? <Check className="h-3.5 w-3.5 text-green-500 shrink-0" /> : <ShoppingCart className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                                          <span className={ing.fromPantry ? '' : 'text-muted-foreground'}>{ing.quantity && `${ing.quantity} `}{ing.name}</span>
                                          {ing.fromPantry && <Badge variant="secondary" className="text-[9px] font-sans">in pantry</Badge>}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {stps.length > 0 && (
                                  <div>
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2 font-sans">Instructions</h4>
                                    <ol className="space-y-2">
                                      {stps.map((step, j) => (
                                        <li key={j} className="flex gap-3 text-sm font-sans">
                                          <span className="shrink-0 w-6 h-6 rounded-full bg-accent/20 text-accent text-xs flex items-center justify-center font-semibold">{j + 1}</span>
                                          <span className="leading-relaxed text-muted-foreground">{step}</span>
                                        </li>
                                      ))}
                                    </ol>
                                  </div>
                                )}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* POLLS                                                         */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'polls' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-xl tracking-wide">Family Polls</h2>
                  {role === 'admin' && <Button onClick={() => setPollFormOpen(true)} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans"><Plus className="h-4 w-4 mr-1" /> Create Poll</Button>}
                </div>

                <Dialog open={pollFormOpen} onOpenChange={setPollFormOpen}>
                  <DialogContent className="bg-card border-border">
                    <DialogHeader>
                      <DialogTitle className="font-serif tracking-wide">Create New Poll</DialogTitle>
                      <DialogDescription className="text-sm text-muted-foreground font-sans">Ask your family a question.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div><Label className="font-sans text-xs">Question *</Label><Input value={pollForm.question} onChange={(e) => setPollForm(p => ({ ...p, question: e.target.value }))} placeholder="What should we cook?" className="bg-background border-border mt-1 font-sans" /></div>
                      <div className="space-y-2">
                        <Label className="font-sans text-xs">Options</Label>
                        {pollForm.options.map((opt, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <Input value={opt} onChange={(e) => { const no = [...pollForm.options]; no[idx] = e.target.value; setPollForm(p => ({ ...p, options: no })) }} placeholder={`Option ${idx + 1}`} className="bg-background border-border font-sans" />
                            {idx > 1 && <button onClick={() => setPollForm(p => ({ ...p, options: p.options.filter((_, i) => i !== idx) }))} className="p-1.5 rounded hover:bg-secondary"><X className="h-4 w-4 text-destructive" /></button>}
                          </div>
                        ))}
                        {pollForm.options.length < 6 && <Button variant="ghost" size="sm" onClick={() => setPollForm(p => ({ ...p, options: [...p.options, ''] }))} className="text-accent text-xs font-sans"><Plus className="h-3 w-3 mr-1" /> Add Option</Button>}
                      </div>
                      <div><Label className="font-sans text-xs">Deadline</Label><Input type="date" value={pollForm.deadline} onChange={(e) => setPollForm(p => ({ ...p, deadline: e.target.value }))} className="bg-background border-border mt-1 font-sans" /></div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setPollFormOpen(false)} className="font-sans">Cancel</Button>
                      <Button onClick={handleCreatePoll} disabled={!pollForm.question.trim() || pollForm.options.filter(o => o.trim()).length < 2} className="bg-accent text-accent-foreground hover:bg-accent/90 font-sans">Create Poll</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {polls.length === 0 ? (
                  <Card className="bg-card border-border">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <Vote className="h-16 w-16 text-muted-foreground opacity-20 mb-4" />
                      <h3 className="font-serif text-lg tracking-wide mb-1">No polls yet</h3>
                      <p className="text-sm text-muted-foreground font-sans">Create a poll to get your family voting!</p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-4">
                    {polls.map(poll => {
                      const tv = poll.options.reduce((s, o) => s + o.votes, 0)
                      const hv = poll.votedBy.includes('You')
                      return (
                        <Card key={poll.id} className="bg-card border-border">
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between">
                              <div><CardTitle className="font-serif text-base tracking-wide">{poll.question}</CardTitle><CardDescription className="font-sans text-xs">{tv} vote{tv !== 1 ? 's' : ''}{poll.deadline ? ` | Ends ${fmtDate(poll.deadline)}` : ''}</CardDescription></div>
                              <Badge variant={poll.active ? 'default' : 'secondary'} className="text-[10px] font-sans">{poll.active ? 'Active' : 'Closed'}</Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-2">
                            {poll.options.map(opt => {
                              const pct = tv > 0 ? Math.round((opt.votes / tv) * 100) : 0
                              return (
                                <button key={opt.id} onClick={() => !hv && poll.active && handleVote(poll.id, opt.id)} disabled={hv || !poll.active}
                                  className={`w-full text-left p-3 rounded-lg border transition-all font-sans text-sm ${hv ? 'border-border cursor-default' : 'border-border hover:border-accent/50 cursor-pointer'}`}>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className={hv && pct === Math.max(...poll.options.map(o => tv > 0 ? Math.round((o.votes / tv) * 100) : 0)) ? 'font-medium text-accent' : ''}>{opt.text}</span>
                                    {hv && <span className="text-xs text-muted-foreground">{pct}%</span>}
                                  </div>
                                  {hv && <Progress value={pct} className="h-1.5" />}
                                </button>
                              )
                            })}
                            {hv && <p className="text-[10px] text-muted-foreground text-center font-sans">You have voted</p>}
                          </CardContent>
                        </Card>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* CHAT                                                          */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'chat' && (
              <div className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-8rem)]">
                <h2 className="font-serif text-xl tracking-wide mb-4">Family Chat</h2>
                <Card className="bg-card border-border flex-1 flex flex-col overflow-hidden">
                  <ScrollArea className="flex-1 p-4">
                    {chatMessages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-16">
                        <MessageSquare className="h-12 w-12 text-muted-foreground opacity-20 mb-3" />
                        <p className="text-sm text-muted-foreground font-sans">Start a conversation with your family</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {chatMessages.map((msg, idx) => {
                          const isYou = msg.sender === 'You'
                          const prev = idx > 0 ? chatMessages[idx - 1] : null
                          const showDateSep = !prev || new Date(msg.timestamp).toDateString() !== new Date(prev.timestamp).toDateString()
                          return (
                            <React.Fragment key={msg.id}>
                              {showDateSep && <div className="flex items-center gap-3 py-2"><Separator className="flex-1" /><span className="text-[10px] text-muted-foreground font-sans shrink-0">{fmtDate(msg.timestamp)}</span><Separator className="flex-1" /></div>}
                              <div className={`flex gap-2 ${isYou ? 'flex-row-reverse' : ''}`}>
                                <Avatar className="h-7 w-7 shrink-0"><AvatarFallback className={`text-[10px] font-sans ${SENDER_BG[msg.sender] || 'bg-secondary'} text-foreground`}>{msg.avatar || msg.sender[0]}</AvatarFallback></Avatar>
                                <div className={`max-w-[75%] ${isYou ? 'text-right' : ''}`}>
                                  <div className="flex items-baseline gap-2 mb-0.5">
                                    {!isYou && <span className="text-xs font-medium font-sans">{msg.sender}</span>}
                                    <span className="text-[10px] text-muted-foreground font-sans">{fmtTime(msg.timestamp)}</span>
                                  </div>
                                  <div className={`inline-block px-3 py-2 rounded-xl text-sm font-sans leading-relaxed ${isYou ? 'bg-accent text-accent-foreground rounded-br-md' : 'bg-secondary rounded-bl-md'}`}>{msg.text}</div>
                                </div>
                              </div>
                            </React.Fragment>
                          )
                        })}
                        <div ref={chatEndRef} />
                      </div>
                    )}
                  </ScrollArea>
                  <div className="p-3 border-t border-border flex gap-2">
                    <Input value={chatInput} onChange={(e) => setChatInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSendChat()} placeholder="Type a message..." className="bg-background border-border font-sans" />
                    <Button onClick={handleSendChat} disabled={!chatInput.trim()} size="icon" className="bg-accent text-accent-foreground hover:bg-accent/90 shrink-0"><Send className="h-4 w-4" /></Button>
                  </div>
                </Card>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SHOPPING LIST                                                 */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'shopping' && (
              <div className="space-y-6 max-w-3xl mx-auto">
                <div><h2 className="font-serif text-xl tracking-wide">Shopping List</h2><p className="text-sm text-muted-foreground font-sans">{shoppingItems.filter(i => !i.completed).length} item{shoppingItems.filter(i => !i.completed).length !== 1 ? 's' : ''} remaining</p></div>

                <Card className="bg-card border-border">
                  <CardContent className="p-4">
                    <div className="flex gap-2">
                      <Input value={shoppingInput} onChange={(e) => setShoppingInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAddShopping()} placeholder="Add an item..." className="bg-background border-border font-sans" />
                      <Select value={shoppingCategory} onValueChange={setShoppingCategory}>
                        <SelectTrigger className="w-32 bg-background border-border font-sans"><SelectValue /></SelectTrigger>
                        <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button onClick={handleAddShopping} disabled={!shoppingInput.trim()} className="bg-accent text-accent-foreground hover:bg-accent/90 shrink-0 font-sans"><Plus className="h-4 w-4" /></Button>
                    </div>
                  </CardContent>
                </Card>

                {shoppingItems.length === 0 ? (
                  <Card className="bg-card border-border">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <ShoppingCart className="h-16 w-16 text-muted-foreground opacity-20 mb-4" />
                      <h3 className="font-serif text-lg tracking-wide mb-1">Shopping list is empty</h3>
                      <p className="text-sm text-muted-foreground font-sans">Add items you need to buy</p>
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="bg-card border-border">
                    <CardContent className="p-0">
                      {(() => {
                        const grouped: Record<string, ShoppingItem[]> = {}
                        shoppingItems.forEach(i => { const c = i.category || 'Other'; if (!grouped[c]) grouped[c] = []; grouped[c].push(i) })
                        return Object.entries(grouped).map(([cat, items]) => (
                          <div key={cat}>
                            <div className="px-4 py-2 bg-secondary/50 border-b border-border">
                              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-sans">{cat}</span>
                              <Badge variant="secondary" className="ml-2 text-[10px] font-sans">{items.filter(i => !i.completed).length}</Badge>
                            </div>
                            {items.map(item => (
                              <div key={item.id} className="flex items-center gap-3 px-4 py-3 border-b border-border last:border-0 hover:bg-secondary/30 transition-colors">
                                <Checkbox checked={item.completed} onCheckedChange={() => setShoppingItems(p => p.map(i => i.id === item.id ? { ...i, completed: !i.completed } : i))} />
                                <span className={`flex-1 text-sm font-sans ${item.completed ? 'line-through text-muted-foreground' : ''}`}>{item.name}</span>
                                <button onClick={() => setShoppingItems(p => p.filter(i => i.id !== item.id))} className="p-1 rounded hover:bg-secondary transition-colors"><Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" /></button>
                              </div>
                            ))}
                          </div>
                        ))
                      })()}
                    </CardContent>
                  </Card>
                )}

                {shoppingItems.filter(i => i.completed).length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setShoppingItems(p => p.filter(i => !i.completed))} className="text-destructive text-xs font-sans"><Trash2 className="h-3 w-3 mr-1" /> Clear completed</Button>
                )}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* MEMBERS                                                       */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'members' && role === 'admin' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <h2 className="font-serif text-xl tracking-wide">Family Members</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card className="bg-card border-border">
                    <CardHeader className="pb-2"><CardTitle className="font-serif text-base tracking-wide">Current Members</CardTitle></CardHeader>
                    <CardContent>
                      {members.length === 0 ? (
                        <div className="text-center py-8"><Users className="h-10 w-10 text-muted-foreground opacity-20 mx-auto mb-2" /><p className="text-sm text-muted-foreground font-sans">No members yet</p></div>
                      ) : (
                        <div className="space-y-3">
                          {members.map(m => (
                            <div key={m.id} className="flex items-center gap-3 p-3 rounded-lg bg-secondary/30">
                              <Avatar className="h-9 w-9"><AvatarFallback className="bg-accent/20 text-accent text-xs font-sans">{m.name.split(' ').map(n => n[0]).join('')}</AvatarFallback></Avatar>
                              <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate font-sans">{m.name}</p><p className="text-xs text-muted-foreground font-sans">{m.email}</p></div>
                              <div className="text-right shrink-0">
                                <Badge variant={m.role === 'Admin' ? 'default' : 'secondary'} className="text-[10px] font-sans">{m.role === 'Admin' && <Crown className="h-2.5 w-2.5 mr-0.5" />}{m.role}</Badge>
                                <p className="text-[10px] text-muted-foreground mt-0.5 font-sans">Joined {fmtDate(m.joinDate)}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <div className="space-y-4">
                    <Card className="bg-card border-border">
                      <CardHeader className="pb-2">
                        <CardTitle className="font-serif text-base tracking-wide">Invite New Member</CardTitle>
                        <CardDescription className="font-sans text-xs">Send a family invitation email via AI agent</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div><Label className="font-sans text-xs">Recipient Email *</Label><Input type="email" value={inviteForm.email} onChange={(e) => setInviteForm(p => ({ ...p, email: e.target.value }))} placeholder="family@example.com" className="bg-background border-border mt-1 font-sans" /></div>
                        <div><Label className="font-sans text-xs">Recipient Name (optional)</Label><Input value={inviteForm.name} onChange={(e) => setInviteForm(p => ({ ...p, name: e.target.value }))} placeholder="John" className="bg-background border-border mt-1 font-sans" /></div>
                        <Button onClick={handleSendInvite} disabled={inviteLoading || !inviteForm.email} className="w-full bg-accent text-accent-foreground hover:bg-accent/90 font-sans">
                          {inviteLoading ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Sending...</> : <><Mail className="h-4 w-4 mr-2" /> Send Invite</>}
                        </Button>
                        {inviteError && <p className="text-xs text-destructive font-sans flex items-center gap-1"><XCircle className="h-3 w-3" /> {inviteError}</p>}
                        {inviteResult && (
                          <div className={`p-3 rounded-lg text-xs font-sans ${inviteResult.emailSent ? 'bg-green-900/20 border border-green-800/30' : 'bg-destructive/10 border border-destructive/20'}`}>
                            <div className="flex items-center gap-1.5 mb-1 font-medium">
                              {inviteResult.emailSent ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />}
                              {inviteResult.emailSent ? 'Invitation Sent' : 'Failed to Send'}
                            </div>
                            <p className="text-muted-foreground">{inviteResult.confirmationMessage}</p>
                            {inviteResult.recipientEmail && <p className="text-muted-foreground mt-0.5">To: {inviteResult.recipientEmail}</p>}
                            {inviteResult.subject && <p className="text-muted-foreground mt-0.5">Subject: {inviteResult.subject}</p>}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {pendingInvites.length > 0 && (
                      <Card className="bg-card border-border">
                        <CardHeader className="pb-2"><CardTitle className="font-serif text-sm tracking-wide">Pending Invitations</CardTitle></CardHeader>
                        <CardContent>
                          <div className="space-y-2">
                            {pendingInvites.map((inv, idx) => (
                              <div key={idx} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                                <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-sm font-sans">{inv.email}</span></div>
                                <span className="text-[10px] text-muted-foreground font-sans">Sent {fmtDate(inv.sentAt)}</span>
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SCHEDULE MANAGEMENT                                           */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {currentPage === 'schedule' && role === 'admin' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div>
                  <h2 className="font-serif text-xl tracking-wide">Schedule Management</h2>
                  <p className="text-sm text-muted-foreground font-sans">Manage the automated Pantry Alert schedule.</p>
                </div>
                {scheduleError && <p className="text-xs text-destructive font-sans">{scheduleError}</p>}
                {scheduleActionMsg && <p className="text-xs text-accent font-sans">{scheduleActionMsg}</p>}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Card className="bg-card border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="font-serif text-base tracking-wide">Pantry Alert Schedule</CardTitle>
                      <CardDescription className="font-sans text-xs">Automated daily pantry monitoring</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {scheduleLoading && !schedule ? (
                        <div className="space-y-3"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-3/4" /></div>
                      ) : (
                        <>
                          <div className="space-y-3">
                            <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground font-sans">Status</span><Badge variant={schedule?.is_active ? 'default' : 'secondary'} className="text-[10px] font-sans">{schedule?.is_active ? 'Active' : 'Paused'}</Badge></div>
                            <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground font-sans">Frequency</span><span className="text-xs font-sans">{schedule?.cron_expression ? cronToHuman(schedule.cron_expression) : 'Every day at 8:00'}</span></div>
                            <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground font-sans">Timezone</span><span className="text-xs font-sans">{schedule?.timezone || 'America/New_York'}</span></div>
                            {schedule?.next_run_time && <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground font-sans">Next Run</span><span className="text-xs font-sans">{fmtDate(schedule.next_run_time)} {fmtTime(schedule.next_run_time)}</span></div>}
                            {schedule?.last_run_at && <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground font-sans">Last Run</span><div className="flex items-center gap-1">{schedule.last_run_success ? <CheckCircle2 className="h-3 w-3 text-green-500" /> : <XCircle className="h-3 w-3 text-destructive" />}<span className="text-xs font-sans">{fmtDate(schedule.last_run_at)} {fmtTime(schedule.last_run_at)}</span></div></div>}
                          </div>
                          <Separator />
                          <div className="flex gap-2">
                            <Button onClick={handleToggleSchedule} disabled={scheduleLoading} variant={schedule?.is_active ? 'destructive' : 'default'} className={`flex-1 font-sans text-xs ${!schedule?.is_active ? 'bg-accent text-accent-foreground hover:bg-accent/90' : ''}`}>
                              {scheduleLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : schedule?.is_active ? <><Pause className="h-3 w-3 mr-1" /> Pause</> : <><Play className="h-3 w-3 mr-1" /> Activate</>}
                            </Button>
                            <Button onClick={handleTriggerNow} disabled={scheduleLoading} variant="outline" className="flex-1 font-sans text-xs">
                              {scheduleLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <><RotateCcw className="h-3 w-3 mr-1" /> Run Now</>}
                            </Button>
                          </div>
                          <Button onClick={loadScheduleData} disabled={scheduleLoading} variant="ghost" size="sm" className="w-full text-xs font-sans"><RefreshCw className={`h-3 w-3 mr-1 ${scheduleLoading ? 'animate-spin' : ''}`} /> Refresh</Button>
                        </>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="bg-card border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="font-serif text-base tracking-wide">Run History</CardTitle>
                      <CardDescription className="font-sans text-xs">Recent execution logs</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <ScrollArea className="h-64">
                        {scheduleLoading && scheduleLogs.length === 0 ? (
                          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                        ) : scheduleLogs.length === 0 ? (
                          <div className="flex flex-col items-center justify-center h-40 text-center"><Archive className="h-8 w-8 text-muted-foreground opacity-20 mb-2" /><p className="text-xs text-muted-foreground font-sans">No execution logs yet</p></div>
                        ) : (
                          <div className="space-y-2">
                            {scheduleLogs.map(log => (
                              <div key={log.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-secondary/30 text-xs font-sans">
                                {log.success ? <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" /> : <XCircle className="h-4 w-4 text-destructive shrink-0" />}
                                <div className="flex-1 min-w-0"><p className="font-medium">{log.success ? 'Success' : 'Failed'}</p><p className="text-[10px] text-muted-foreground">{fmtDate(log.executed_at)} {fmtTime(log.executed_at)}</p></div>
                                {log.error_message && <span className="text-[10px] text-destructive truncate max-w-[100px]">{log.error_message}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </ScrollArea>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}

            {/* Member-only: redirect from admin pages */}
            {(currentPage === 'members' || currentPage === 'schedule') && role === 'member' && (
              <Card className="bg-card border-border max-w-md mx-auto">
                <CardContent className="flex flex-col items-center justify-center py-16">
                  <ShieldAlert className="h-12 w-12 text-muted-foreground opacity-30 mb-3" />
                  <h3 className="font-serif text-lg tracking-wide mb-1">Admin Only</h3>
                  <p className="text-sm text-muted-foreground font-sans text-center">This page is only accessible to admins. Switch to Admin mode in the sidebar.</p>
                </CardContent>
              </Card>
            )}

          </main>
        </div>
      </div>
    </ErrorBoundary>
  )
}
