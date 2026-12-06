import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { supabase } from './supabaseClient'
import { apiRequest } from './api'

const initialCases = [
  { id: 'CR-1001', crimeType: 'Theft', location: 'Vijayawada', date: '2026-11-28', status: 'Pending', description: 'Reported theft incident.' },
  { id: 'CR-1002', crimeType: 'Cybercrime', location: 'Guntur', date: '2026-11-29', status: 'Investigating', description: 'Online financial fraud complaint.' },
  { id: 'CR-1003', crimeType: 'Fraud', location: 'Tenali', date: '2026-11-30', status: 'Closed', description: 'Fraud complaint under review.' },
  { id: 'CR-1004', crimeType: 'Cybercrime', location: 'Vijayawada', date: '2026-11-18', status: 'Investigating', description: 'Cybercrime investigation.' }
]

const initialPersons = [
  { id: 'PER-101', name: 'Arun Kumar', age: '32', gender: 'Male', phone: '9876500001', role: 'Complainant', address: 'Vijayawada' },
  { id: 'PER-102', name: 'Kavya Reddy', age: '27', gender: 'Female', phone: '9876500002', role: 'Witness', address: 'Guntur' },
  { id: 'PER-103', name: 'Rahul Varma', age: '29', gender: 'Male', phone: '9876500003', role: 'Victim', address: 'Tenali' }
]

const configs = {
  cases: {
    title: 'Crime Case',
    singular: 'Case',
    prefix: 'CR',
    fields: [
      { name: 'crimeType', label: 'Crime Type', type: 'select', options: ['Theft', 'Cybercrime', 'Fraud', 'Assault', 'Robbery', 'Missing Person', 'Other'] },
      { name: 'location', label: 'Incident Location', placeholder: 'Enter incident location' },
      { name: 'date', label: 'Incident Date', type: 'date' },
      { name: 'status', label: 'Case Status', type: 'select', options: ['Pending', 'Investigating', 'Closed'] },
      { name: 'description', label: 'Case Description', type: 'textarea', placeholder: 'Enter detailed incident description', full: true }
    ],
    columns: [
      ['id', 'Case ID'], ['crimeType', 'Crime Type'], ['location', 'Location'], ['date', 'Incident Date'], ['status', 'Status']
    ]
  },
  officers: {
    title: 'Police Officer',
    singular: 'Officer',
    prefix: 'OFF',
    fields: [
      { name: 'name', label: 'Officer Name', full: true },
      { name: 'email', label: 'Email Address' },
      { name: 'roleLabel', label: 'Assigned Role' },
      { name: 'approvalStatus', label: 'Approval Status' },
      { name: 'accountStatus', label: 'Account Status' },
      { name: 'registeredAt', label: 'Registration Date' }
    ],
    columns: [
      ['name', 'Name'], ['email', 'Email'], ['roleLabel', 'Role'], ['approvalStatus', 'Approval'], ['accountStatus', 'Account Status']
    ]
  },
  persons: {
    title: 'Person',
    singular: 'Person',
    prefix: 'PER',
    fields: [
      { name: 'name', label: 'Full Name', placeholder: 'Enter full name', full: true },
      { name: 'age', label: 'Age', type: 'number', placeholder: 'Enter age' },
      { name: 'gender', label: 'Gender', type: 'select', options: ['Female', 'Male', 'Other', 'Prefer not to say'] },
      { name: 'phone', label: 'Phone Number', type: 'tel', placeholder: 'Enter phone number' },
      { name: 'role', label: 'Role in Case', type: 'select', options: ['Complainant', 'Victim', 'Witness', 'Suspect', 'Other'] },
      { name: 'address', label: 'Address', placeholder: 'Enter address', full: true },
      { name: 'case_id', label: 'Crime Case', type: 'caseSelect', full: true }
    ],
    columns: [
      ['id', 'Person ID'], ['name', 'Name'], ['age', 'Age'], ['gender', 'Gender'], ['phone', 'Phone'], ['role', 'Role'], ['address', 'Address'], ['caseLabel', 'Crime Case']
    ]
  }
}

function readStoredList(key, fallback) {
  try {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : fallback
  } catch {
    return fallback
  }
}


function mapDatabaseCase(row) {
  const statusMap = { registered: 'Pending', assigned: 'Investigating', under_investigation: 'Investigating', pending_review: 'Pending', closed: 'Closed' }
  return { id: row.case_number || `CASE-${row.case_id}`, databaseId: row.case_id, crimeType: row.title || 'Other', location: row.incident_location || '', date: row.incident_date ? String(row.incident_date).slice(0, 10) : '', status: statusMap[row.status] || row.status || 'Pending', description: row.description || '' }
}
function mapUiStatusToDatabase(status) {
  return { Pending: 'registered', Investigating: 'under_investigation', Closed: 'closed' }[status] || 'registered'
}

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [currentRole, setCurrentRole] = useState('police_officer')
  const [currentUser, setCurrentUser] = useState(null)
  const [currentDepartmentId, setCurrentDepartmentId] = useState(null)
  const [casesLoading, setCasesLoading] = useState(false)
  const [casesError, setCasesError] = useState('')
  const [approvalRows, setApprovalRows] = useState([])
  const [managedUsers, setManagedUsers] = useState([])
  const [roleSelections, setRoleSelections] = useState({})
  const [roleUpdateBusy, setRoleUpdateBusy] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [authPage, setAuthPage] = useState('login')
  const [authRole, setAuthRole] = useState('admin')
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', confirmPassword: '' })
  const [authError, setAuthError] = useState('')
  const [pendingRegistrations, setPendingRegistrations] = useState(() => readStoredList('crimetrack_registrations', []))
  const [cases, setCases] = useState([])
  const [myAssignedCases, setMyAssignedCases] = useState([])
  const [assignedCasesLoading, setAssignedCasesLoading] = useState(false)
  const [assignedCasesError, setAssignedCasesError] = useState('')
  const [officerDirectory, setOfficerDirectory] = useState([])
  const [persons, setPersons] = useState([])
  const [personsLoading, setPersonsLoading] = useState(false)
  const [personRoleFilter, setPersonRoleFilter] = useState('All')
  const [modal, setModal] = useState(null)
  const [assignmentModal, setAssignmentModal] = useState(null)
  const [caseAssignments, setCaseAssignments] = useState([])
  const [assignmentOfficerId, setAssignmentOfficerId] = useState('')
  const [assignmentBusy, setAssignmentBusy] = useState(false)
  const [assignmentError, setAssignmentError] = useState('')
  const [formData, setFormData] = useState({})
  const [investigationNotes, setInvestigationNotes] = useState([])
  const [investigationNoteText, setInvestigationNoteText] = useState('')
  const [notesLoading, setNotesLoading] = useState(false)
  const [notesError, setNotesError] = useState('')
  const [notesSaving, setNotesSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [aiQuestion, setAiQuestion] = useState('')
  const [classificationDescription, setClassificationDescription] = useState('')
  const [classificationResult, setClassificationResult] = useState(null)
  const [classificationOfficerSeverity, setClassificationOfficerSeverity] = useState('')
  const [classificationOfficerPriority, setClassificationOfficerPriority] = useState('')
  const [classificationBusy, setClassificationBusy] = useState(false)
  const [classificationError, setClassificationError] = useState('')
  const [classificationCaseId, setClassificationCaseId] = useState('')
  const [classificationSaving, setClassificationSaving] = useState(false)
  const [classificationSaveMessage, setClassificationSaveMessage] = useState('')
  const [classificationRows, setClassificationRows] = useState([])
  const [classificationRowsLoading, setClassificationRowsLoading] = useState(false)
  const [classificationRowsError, setClassificationRowsError] = useState('')
  const [classificationReviewDrafts, setClassificationReviewDrafts] = useState({})
  const [classificationHistory, setClassificationHistory] = useState({})
  const [classificationHistoryOpen, setClassificationHistoryOpen] = useState({})
  const [classificationReviewBusy, setClassificationReviewBusy] = useState('')
  const [aiMessages, setAiMessages] = useState([
    { from: 'ai', text: 'Hello, Officer! I can help you explore case records. What would you like to know?' }
  ])

  useEffect(() => {
    let alive = true
    const loadSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session || !alive) return
      const { data: profile, error } = await supabase.from('profiles').select('*').eq('id', session.user.id).single()
      if (!alive) return
      if (error || !profile || profile.approval_status !== 'approved' || profile.is_active !== true) {
        await supabase.auth.signOut()
        return
      }
      setCurrentUser(session.user)
      setCurrentDepartmentId(profile.department_id ?? null)
      setCurrentRole(profile.role)
      setIsAuthenticated(true)
    }
    loadSession()
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setIsAuthenticated(false)
        setCurrentUser(null)
        setCurrentDepartmentId(null)
        setCases([])
      }
    })
    return () => { alive = false; listener.subscription.unsubscribe() }
  }, [])

  async function loadPendingApprovals() {
    const { data, error } = await supabase.from('profiles')
      .select('id, full_name, email, role, approval_status, is_active, created_at')
      .eq('approval_status', 'pending').order('created_at', { ascending: true })
    if (error) { setAuthError(error.message); return }
    setApprovalRows(data || [])
  }

  async function loadManagedUsers() {
    const { data, error } = await supabase.from('profiles')
      .select('id, full_name, email, role, approval_status, is_active, created_at')
      .order('created_at', { ascending: false })
    if (error) { setAuthError(error.message); return }
    setManagedUsers(data || [])
    setRoleSelections(Object.fromEntries((data || []).map(user => [user.id, user.role])))
  }

  async function loadOfficerDirectory() {
    const { data, error } = await supabase.from('profiles')
      .select('id, full_name, email, role, department_id, approval_status, is_active, created_at')
      .eq('approval_status', 'approved')
      .eq('is_active', true)
      .in('role', ['police_officer', 'senior_officer'])
      .order('created_at', { ascending: false })
    if (error) { setAuthError(error.message); return }
    setOfficerDirectory((data || []).map(user => ({
      id: user.id,
      departmentId: user.department_id ?? null,
      name: user.full_name || 'Name not provided',
      email: user.email || '',
      roleLabel: user.role === 'senior_officer' ? 'Senior Officer' : 'Police Officer',
      approvalStatus: 'Approved',
      accountStatus: user.is_active ? 'Active' : 'Inactive',
      registeredAt: user.created_at ? new Date(user.created_at).toLocaleDateString() : '—'
    })))
  }

  async function openAssignmentModal(record) {
    if (!record.databaseId) {
      window.alert('Database case ID is missing. Refresh the case list and try again.')
      return
    }

    setAssignmentModal(record)
    setAssignmentOfficerId('')
    setAssignmentError('')
    setCaseAssignments([])
    setAssignmentBusy(true)

    try {
      const [, assignments] = await Promise.all([
        loadOfficerDirectory(),
        apiRequest(`/cases/${record.databaseId}/assignments`)
      ])
      setCaseAssignments(Array.isArray(assignments) ? assignments : [])
    } catch (error) {
      setAssignmentError(error.message || 'Could not load case assignments.')
    } finally {
      setAssignmentBusy(false)
    }
  }

  async function submitOfficerAssignment(event) {
    event.preventDefault()
    if (!assignmentModal || !assignmentOfficerId) return

    setAssignmentBusy(true)
    setAssignmentError('')
    try {
      await apiRequest(`/cases/${assignmentModal.databaseId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({ officer_id: assignmentOfficerId })
      })
      const assignments = await apiRequest(`/cases/${assignmentModal.databaseId}/assignments`)
      setCaseAssignments(Array.isArray(assignments) ? assignments : [])
      setAssignmentOfficerId('')
    } catch (error) {
      setAssignmentError(error.message || 'Could not assign officer.')
    } finally {
      setAssignmentBusy(false)
    }
  }

  async function removeOfficerAssignment(assignmentId) {
    if (!assignmentModal) return
    if (!window.confirm('Remove this officer from the case?')) return

    setAssignmentBusy(true)
    setAssignmentError('')
    try {
      await apiRequest(
        `/cases/${assignmentModal.databaseId}/assignments/${assignmentId}`,
        { method: 'DELETE' }
      )
      const assignments = await apiRequest(`/cases/${assignmentModal.databaseId}/assignments`)
      setCaseAssignments(Array.isArray(assignments) ? assignments : [])
    } catch (error) {
      setAssignmentError(error.message || 'Could not remove officer assignment.')
    } finally {
      setAssignmentBusy(false)
    }
  }

  function closeAssignmentModal() {
    setAssignmentModal(null)
    setCaseAssignments([])
    setAssignmentOfficerId('')
    setAssignmentError('')
  }

  async function updateUserRole(userId) {
    const selectedRole = roleSelections[userId]
    if (!['police_officer', 'senior_officer'].includes(selectedRole)) return
    setRoleUpdateBusy(userId)
    const { error } = await supabase.from('profiles').update({ role: selectedRole }).eq('id', userId)
    setRoleUpdateBusy('')
    if (error) { window.alert(`Could not update role: ${error.message}`); return }
    window.alert('User role updated successfully.')
    await loadManagedUsers()
  }

  async function updateApproval(userId, approved) {
    const { error } = await supabase.from('profiles').update({
      approval_status: approved ? 'approved' : 'rejected',
      is_active: approved
    }).eq('id', userId)
    if (error) { window.alert(`Could not update account: ${error.message}`); return }
    await loadPendingApprovals()
  }


  useEffect(() => {
    if (!isAuthenticated || currentRole !== 'police_officer') {
      setMyAssignedCases([])
      return
    }
    let cancelled = false
    async function loadMyAssignedCases() {
      setAssignedCasesLoading(true)
      setAssignedCasesError('')
      try {
        const rows = await apiRequest('/cases/my-assigned')
        if (!cancelled) setMyAssignedCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
      } catch (error) {
        if (!cancelled) setAssignedCasesError(error.message || 'Could not load your assigned cases.')
      } finally {
        if (!cancelled) setAssignedCasesLoading(false)
      }
    }
    loadMyAssignedCases()
    return () => { cancelled = true }
  }, [isAuthenticated, currentRole])

  useEffect(() => {
    if (!isAuthenticated || currentRole === 'police_officer') return
    let cancelled = false
    async function loadCasesFromBackend() {
      setCasesLoading(true)
      setCasesError('')
      try {
        const rows = await apiRequest('/cases/')
        if (!cancelled) setCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
      } catch (error) {
        if (!cancelled) setCasesError(error.message || 'Could not load cases from backend.')
      } finally {
        if (!cancelled) setCasesLoading(false)
      }
    }
    loadCasesFromBackend()
    return () => { cancelled = true }
  }, [isAuthenticated, currentRole])


  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    const loadPersons = async () => {
      setPersonsLoading(true)
      try {
        const rows = await apiRequest('/cases/persons')
        if (!cancelled) setPersons((rows || []).map(row => ({ ...row, id: `PER-${row.person_id}`, caseLabel: row.case_number || `Case #${row.case_id}`, case_id: String(row.case_id) })))
      } catch (error) { if (!cancelled) setCasesError(error.message || 'Could not load persons.') }
      finally { if (!cancelled) setPersonsLoading(false) }
    }
    loadPersons()
    return () => { cancelled = true }
  }, [isAuthenticated, currentRole])

  useEffect(() => { localStorage.setItem('crimetrack_registrations', JSON.stringify(pendingRegistrations)) }, [pendingRegistrations])

  useEffect(() => {
    if (!isAuthenticated) { setClassificationRows([]); return }
    let cancelled = false
    async function loadSavedClassifications() {
      setClassificationRowsLoading(true)
      setClassificationRowsError('')
      try {
        const rows = await apiRequest('/cases/classifications')
        if (!cancelled) setClassificationRows(Array.isArray(rows) ? rows : [])
      } catch (error) {
        if (!cancelled) setClassificationRowsError(error.message || 'Could not load saved classifications.')
      } finally {
        if (!cancelled) setClassificationRowsLoading(false)
      }
    }
    loadSavedClassifications()
    return () => { cancelled = true }
  }, [isAuthenticated, currentRole])

  const menuItems = [
    { name: 'Dashboard', icon: '▦' },
    { name: 'Crime Cases', icon: '📁' },
    { name: 'Officers', icon: '👮' },
    { name: 'Persons', icon: '👥' },
    { name: 'Reports', icon: '📊' },
    { name: 'AI Assistant', icon: '🤖' },
    { name: 'Settings', icon: '⚙' }
  ]

  // Frontend-only demo permissions. These are for UI testing, not security.
  const roleAccess = {
    admin: {
      label: 'Administrator',
      pages: ['Dashboard', 'Crime Cases', 'Officers', 'Persons', 'Reports', 'AI Assistant', 'Settings'],
      manage: ['cases', 'officers', 'persons']
    },
    senior_officer: {
      label: 'Senior Officer',
      pages: ['Dashboard', 'Crime Cases', 'Officers', 'Persons', 'Reports', 'AI Assistant'],
      manage: ['cases', 'persons']
    },
    police_officer: {
      label: 'Police Officer',
      pages: ['Dashboard', 'Crime Cases', 'Persons', 'AI Assistant'],
      manage: []
    }
  }
  const visibleMenuItems = menuItems.filter(item => roleAccess[currentRole].pages.includes(item.name))

  function canManageEntity(entity) {
    return roleAccess[currentRole].manage.includes(entity)
  }

  function changeDemoRole(role) {
    setCurrentRole(role)
    setActivePage('Dashboard')
    setSearch('')
    setStatusFilter('All')
    closeModal()
  }

  const dataMap = { cases: currentRole === 'police_officer' ? myAssignedCases : cases, officers: officerDirectory, persons }
  const setters = { cases: setCases, persons: setPersons }

  const stats = useMemo(() => ({
    total: cases.length,
    pending: cases.filter(c => c.status === 'Pending').length,
    investigating: cases.filter(c => c.status === 'Investigating').length,
    closed: cases.filter(c => c.status === 'Closed').length
  }), [cases])

  function openModal(entity, mode, record = null) {
    const config = configs[entity]
    const defaults = {}
    config.fields.forEach(field => {
      defaults[field.name] = record?.[field.name] ?? (field.name === 'status' ? 'Pending' : field.name === 'case_id' ? '' : '')
    })
    setFormData(defaults)
    setModal({ entity, mode, record })
  }

  function closeModal() {
    setModal(null)
    setFormData({})
  }

  async function handleSave(event) {
    event.preventDefault()
    const { entity, mode, record } = modal
    if (entity === 'officers') { closeModal(); return }
    const config = configs[entity]
    const list = dataMap[entity]
    const updateList = setters[entity]
    if (entity === 'cases') {
      if (mode === 'view') return closeModal()
      if (mode === 'edit' && currentRole !== 'admin') {
        window.alert('Only the administrator can update cases.')
        return
      }
      if (mode === 'add' && !currentDepartmentId) {
        window.alert('Your profile has no department assigned. Ask the administrator to assign your department before creating a case.')
        return
      }
      try {
        const payload = {
          title: formData.crimeType,
          description: formData.description || null,
          status: mapUiStatusToDatabase(formData.status),
          ...(mode === 'add' ? { department_id: Number(currentDepartmentId), opened_by: currentUser?.id } : {}),
          incident_date: formData.date ? `${formData.date}T00:00:00` : null,
          incident_location: formData.location || null
        }
        if (mode === 'edit') {
          if (!record.databaseId) throw new Error('Database case ID is missing. Refresh the case list and try again.')
          await apiRequest(`/cases/${record.databaseId}`, { method: 'PUT', body: JSON.stringify(payload) })
        } else {
          await apiRequest('/cases/', { method: 'POST', body: JSON.stringify(payload) })
        }
        const rows = await apiRequest('/cases/')
        setCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
        setCasesError('')
        closeModal()
      } catch (error) {
        window.alert(`Could not ${mode === 'edit' ? 'update' : 'save'} case: ${error.message}`)
      }
      return
    }
    if (entity === 'persons') {
      try {
        const payload = { ...formData, case_id: Number(formData.case_id), age: formData.age ? Number(formData.age) : null }
        if (mode === 'edit') await apiRequest(`/cases/persons/${record.person_id}`, { method: 'PUT', body: JSON.stringify(payload) })
        else await apiRequest('/cases/persons', { method: 'POST', body: JSON.stringify(payload) })
        const rows = await apiRequest('/cases/persons')
        setPersons((rows || []).map(row => ({ ...row, id: `PER-${row.person_id}`, caseLabel: row.case_number || `Case #${row.case_id}`, case_id: String(row.case_id) })))
        closeModal()
      } catch (error) { window.alert(`Could not save person: ${error.message}`) }
      return
    }
    if (mode === 'add') {
      const nextNumber = list.reduce((max, item) => {
        const number = Number(item.id.split('-')[1]) || 0
        return Math.max(max, number)
      }, 100)
      updateList([...list, { ...formData, id: `${config.prefix}-${nextNumber + 1}` }])
    } else if (mode === 'edit') {
      updateList(list.map(item => item.id === record.id ? { ...formData, id: record.id } : item))
    }
    closeModal()
  }

  async function openInvestigationNotes(record) {
    if (!record?.databaseId) {
      window.alert('Database case ID is missing. Refresh the case list and try again.')
      return
    }
    setModal({ entity: 'cases', mode: 'notes', record })
    setInvestigationNotes([])
    setInvestigationNoteText('')
    setNotesError('')
    setNotesLoading(true)
    try {
      const rows = await apiRequest(`/cases/${record.databaseId}/notes`)
      setInvestigationNotes(Array.isArray(rows) ? rows : [])
    } catch (error) {
      setNotesError(error.message || 'Could not load investigation notes.')
    } finally {
      setNotesLoading(false)
    }
  }

  async function handleSaveInvestigationNote(event) {
    event.preventDefault()
    const record = modal?.record
    const notes = investigationNoteText.trim()
    if (!record?.databaseId || !notes) return
    setNotesSaving(true)
    setNotesError('')
    try {
      await apiRequest(`/cases/${record.databaseId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ notes })
      })
      const rows = await apiRequest(`/cases/${record.databaseId}/notes`)
      setInvestigationNotes(Array.isArray(rows) ? rows : [])
      setInvestigationNoteText('')
    } catch (error) {
      setNotesError(error.message || 'Could not save investigation note.')
    } finally {
      setNotesSaving(false)
    }
  }

  async function handleUpdateAssignedStatus(event) {
    event.preventDefault()
    const record = modal?.record
    if (!record?.databaseId) {
      window.alert('Case database ID is missing. Refresh your assigned cases and try again.')
      return
    }

    try {
      await apiRequest(`/cases/${record.databaseId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: mapUiStatusToDatabase(formData.status) })
      })
      const rows = await apiRequest('/cases/my-assigned')
      setMyAssignedCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
      closeModal()
      window.alert('Case status updated successfully.')
    } catch (error) {
      window.alert(`Could not update case status: ${error.message}`)
    }
  }

  async function handleDelete(entity, record) {
    if (entity === 'officers') return
    if (entity === 'cases') {
      if (currentRole !== 'admin') {
        window.alert('Only the administrator can delete cases.')
        return
      }
      if (!record.databaseId) {
        window.alert('Database case ID is missing. Refresh the case list and try again.')
        return
      }
      if (!window.confirm(`Permanently delete case ${record.id}? This action cannot be undone.`)) return
      try {
        await apiRequest(`/cases/${record.databaseId}`, { method: 'DELETE' })
        const rows = await apiRequest('/cases/')
        setCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
        setCasesError('')
      } catch (error) {
        window.alert(`Could not delete case: ${error.message}`)
      }
      return
    }
    if (!window.confirm(`Are you sure you want to archive ${record.id}?`)) return
    if (entity === 'persons') {
      try {
        await apiRequest(`/cases/persons/${record.person_id}`, { method: 'DELETE' })
        setPersons(prev => prev.filter(item => item.person_id !== record.person_id))
      } catch (error) { window.alert(`Could not archive person: ${error.message}`) }
      return
    }
    setters[entity](dataMap[entity].filter(item => item.id !== record.id))
  }

  function getFilteredRows(entity) {
    let rows = dataMap[entity]
    const term = search.toLowerCase().trim()

    if (term) {
      rows = rows.filter(row => Object.values(row).some(value =>
        String(value).toLowerCase().includes(term)
      ))
    }

    if (entity === 'persons' && personRoleFilter !== 'All') rows = rows.filter(row => row.role === personRoleFilter)
    if (entity === 'cases' && statusFilter !== 'All') {
      rows = rows.filter(row => row.status === statusFilter)
    }
    return rows
  }

  function renderStatus(status) {
    const className = status?.toLowerCase().replaceAll(' ', '-') || 'other'
    return <span className={`status-badge ${className}`}>{status}</span>
  }

  function renderTable(entity) {
    const config = configs[entity]
    const rows = getFilteredRows(entity)

    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {config.columns.map(([key, label]) => <th key={key}>{label}</th>)}
              <th className="actions-heading">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={config.columns.length + 1} className="empty-state">No records found.</td></tr>
            ) : rows.map(row => (
              <tr key={row.id}>
                {config.columns.map(([key]) => (
                  <td key={key}>{key === 'status' ? renderStatus(row[key]) : row[key]}</td>
                ))}
                <td>
                  <div className="row-actions">
                    <button className="icon-button view" title="View" onClick={() => openModal(entity, 'view', row)}>View</button>
                    {entity === 'cases' && (
                      <button className="icon-button view" title="Investigation history" onClick={() => openInvestigationNotes(row)}>Notes</button>
                    )}
                    {entity === 'cases' && ['admin', 'senior_officer'].includes(currentRole) && (
                      <button className="icon-button view" title="Assign officers" onClick={() => openAssignmentModal(row)}>Assign</button>
                    )}
                    {entity === 'cases' && currentRole === 'police_officer' && row.status !== 'Closed' && (
                      <button className="icon-button edit" title="Update assigned case status" onClick={() => openModal('cases', 'status', row)}>Update Status</button>
                    )}
                    {entity === 'cases' && currentRole === 'admin' && <>
                      <button className="icon-button edit" title="Edit case" onClick={() => openModal(entity, 'edit', row)}>Edit</button>
                      <button className="icon-button delete" title="Delete case" onClick={() => handleDelete(entity, row)}>Delete</button>
                    </>}
                    {entity !== 'officers' && entity !== 'cases' && canManageEntity(entity) && <button className="icon-button edit" title="Edit" onClick={() => openModal(entity, 'edit', row)}>Edit</button>}
                    {entity !== 'officers' && entity !== 'cases' && currentRole === 'admin' && <button className="icon-button delete" title="Archive in demo" onClick={() => handleDelete(entity, row)}>Delete</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  function renderEntityPage(entity) {
    const config = configs[entity]
    const heading = entity === 'cases' ? 'Crime Cases' : entity === 'officers' ? 'Police Officers' : 'Persons'
    const description = entity === 'cases'
      ? 'Manage, view, add and update reported crime cases.'
      : entity === 'officers'
        ? 'Directory of officers who registered through the portal and were approved by the administrator.'
        : 'Manage people associated with reported cases.'

    return (
      <>
        <section className="panel page-intro">
          <div>
            <h2>{heading}</h2>
            <p>{description}</p>
          </div>
          {entity !== 'officers' && canManageEntity(entity) && (
            <button className="primary-button" onClick={() => openModal(entity, 'add')}>
              + Add {config.singular}
            </button>
          )}
        </section>

        <section className="stats single-stat">
          <div className="stat-card">
            <span>Total {heading}</span>
            <h2>{dataMap[entity].length}</h2>
            <small>{entity === 'officers' ? 'Approved and active registered accounts' : `Registered ${heading.toLowerCase()}`}</small>
          </div>
        </section>

        <section className="panel data-panel">
          <div className="panel-heading">
            <div>
              <h2>Registered {heading}</h2>
              <p>{entity === 'officers' ? 'Officer accounts are created through Register and appear here after administrator approval.' : 'View and manage all registered records.'}</p>
            </div>
            <div className="table-tools">
              <input
                className="search-input"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={`Search ${config.singular.toLowerCase()}...`}
              />
              {entity === 'persons' && (
                <select value={personRoleFilter} onChange={e => setPersonRoleFilter(e.target.value)}>
                  <option>All</option><option>Complainant</option><option>Victim</option><option>Witness</option><option>Suspect</option><option>Other</option>
                </select>
              )}
              {entity === 'cases' && (
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  <option>All</option>
                  <option>Pending</option>
                  <option>Investigating</option>
                  <option>Closed</option>
                </select>
              )}
            </div>
          </div>
          {entity === 'persons' && personsLoading && <p className="helper-text">Loading persons from database...</p>}
          {entity === 'cases' && casesLoading && <p className="helper-text">Loading cases from database...</p>}
          {entity === 'officers' && <button className="secondary-button" onClick={loadOfficerDirectory}>Refresh officers</button>}
          {entity === 'cases' && casesError && <p className="auth-message">{casesError}</p>}
          {renderTable(entity)}
        </section>
      </>
    )
  }

  function renderDashboard() {
    if (currentRole === 'police_officer') {
      const assignedStats = {
        total: myAssignedCases.length,
        pending: myAssignedCases.filter(item => item.status === 'Pending').length,
        investigating: myAssignedCases.filter(item => item.status === 'Investigating').length,
        closed: myAssignedCases.filter(item => item.status === 'Closed').length
      }
      return (
        <>
          <div className="demo-role-notice">
            <strong>Police Officer view</strong>
            <span>This dashboard displays only cases assigned to your signed-in account.</span>
          </div>
          <section className="stats">
            <div className="stat-card"><span>My Assigned Cases</span><h2>{assignedStats.total}</h2><small>Active assignments</small></div>
            <div className="stat-card"><span>Pending Cases</span><h2>{assignedStats.pending}</h2><small>Awaiting investigation</small></div>
            <div className="stat-card"><span>Under Investigation</span><h2>{assignedStats.investigating}</h2><small>Currently active</small></div>
            <div className="stat-card"><span>Closed Cases</span><h2>{assignedStats.closed}</h2><small>Completed cases</small></div>
          </section>
          <section className="panel data-panel">
            <div className="panel-heading">
              <div><h2>My Assigned Cases</h2><p>Cases assigned to you by an administrator or senior officer.</p></div>
              <button className="secondary-button" type="button" onClick={async () => {
                setAssignedCasesLoading(true); setAssignedCasesError('')
                try {
                  const rows = await apiRequest('/cases/my-assigned')
                  setMyAssignedCases(Array.isArray(rows) ? rows.map(mapDatabaseCase) : [])
                } catch (error) { setAssignedCasesError(error.message || 'Could not refresh assigned cases.') }
                finally { setAssignedCasesLoading(false) }
              }}>Refresh</button>
            </div>
            {assignedCasesLoading && <p className="helper-text">Loading your assigned cases…</p>}
            {assignedCasesError && <p className="auth-message">{assignedCasesError}</p>}
            {!assignedCasesLoading && !assignedCasesError && myAssignedCases.length === 0 && <p className="empty-state">No cases have been assigned to you yet.</p>}
            {myAssignedCases.length > 0 && (
              <div className="table-wrap"><table>
                <thead><tr><th>Case ID</th><th>Crime Type</th><th>Location</th><th>Incident Date</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{myAssignedCases.map(item => (
                  <tr key={item.databaseId || item.id}>
                    <td>{item.id}</td><td>{item.crimeType}</td><td>{item.location || '—'}</td><td>{item.date || '—'}</td>
                    <td>{renderStatus(item.status)}</td>
                    <td><div className="row-actions">
                      <button className="icon-button view" type="button" onClick={() => openModal('cases', 'view', item)}>View</button>
                      {item.status !== 'Closed' && <button className="icon-button edit" type="button" onClick={() => openModal('cases', 'status', item)}>Update Status</button>}
                      <button className="icon-button view" type="button" onClick={() => openInvestigationNotes(item)}>Notes</button>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )
    }
    return (
      <>
        <div className="demo-role-notice">
          <strong>{roleAccess[currentRole].label} view</strong>
          <span>Your role controls which workspace is shown. Crime cases are loaded from the database; Officers and Persons are currently demo records.</span>
        </div>
        <section className="stats">
          <div className="stat-card"><span>Total Cases</span><h2>{stats.total.toLocaleString()}</h2><small>All registered cases</small></div>
          <div className="stat-card"><span>Pending Cases</span><h2>{stats.pending.toLocaleString()}</h2><small>Awaiting investigation</small></div>
          <div className="stat-card"><span>Under Investigation</span><h2>{stats.investigating.toLocaleString()}</h2><small>Currently active</small></div>
          <div className="stat-card"><span>Closed Cases</span><h2>{stats.closed.toLocaleString()}</h2><small>Completed cases</small></div>
        </section>

        <section className="content-grid">
          <div className="panel data-panel">
            <div className="panel-heading">
              <div><h2>Recent Crime Cases</h2><p>Latest registered incidents</p></div>
              <button className="text-button" onClick={() => setActivePage('Crime Cases')}>View all →</button>
            </div>
            {renderTable('cases')}
          </div>

          <div className="panel ai-panel">
            <h2>🤖 AI Case Assistant</h2>
            <p>Ask questions about crime records and get intelligent assistance.</p>
            <div className="ai-message">Hello, Officer! How can I help you today?</div>
            <button className="primary-button full-button" onClick={() => setActivePage('AI Assistant')}>Open AI Assistant →</button>
          </div>
        </section>
      </>
    )
  }

  async function handleCrimeClassification(event) {
    event.preventDefault()
    const description = classificationDescription.trim()
    if (description.length < 20) {
      setClassificationError('Please enter at least 20 characters of incident details.')
      return
    }
    setClassificationBusy(true)
    setClassificationError('')
    setClassificationResult(null)
    try {
      const result = await apiRequest('/cases/ai/classify', {
        method: 'POST',
        body: JSON.stringify({ description })
      })
      setClassificationResult(result)
      setClassificationOfficerSeverity('')
      setClassificationOfficerPriority('')
    } catch (error) {
      setClassificationError(error.message || 'Could not classify this incident.')
    } finally {
      setClassificationBusy(false)
    }
  }

  async function refreshClassifications() {
    setClassificationRowsLoading(true)
    setClassificationRowsError('')
    try {
      const rows = await apiRequest('/cases/classifications')
      setClassificationRows(Array.isArray(rows) ? rows : [])
    } catch (error) {
      setClassificationRowsError(error.message || 'Could not refresh saved classifications.')
    } finally {
      setClassificationRowsLoading(false)
    }
  }

  async function handleSaveClassification() {
    if (!classificationResult) return
    if (!classificationCaseId) {
      setClassificationSaveMessage('Select a crime case before saving this classification.')
      return
    }
    if (!classificationOfficerSeverity || !classificationOfficerPriority) {
      setClassificationSaveMessage('An authorized officer must select severity and priority before saving.')
      return
    }
    setClassificationSaving(true)
    setClassificationSaveMessage('')
    try {
      const saved = await apiRequest('/cases/classifications', {
        method: 'POST',
        body: JSON.stringify({
          case_id: Number(classificationCaseId),
          description: classificationDescription.trim(),
          category: classificationResult.category,
          severity: classificationOfficerSeverity,
          priority: classificationOfficerPriority,
          reasoning: classificationResult.reasoning,
          indicators: classificationResult.indicators || [],
          information_needed: classificationResult.information_needed || []
        })
      })
      setClassificationSaveMessage(`Saved as classification #${saved.classification_id}. It is pending officer review.`)
      await refreshClassifications()
    } catch (error) {
      setClassificationSaveMessage(error.message || 'Could not save this classification.')
    } finally {
      setClassificationSaving(false)
    }
  }

  function updateClassificationDraft(classification, field, value) {
    setClassificationReviewDrafts(previous => ({
      ...previous,
      [classification.classification_id]: {
        category: previous[classification.classification_id]?.category ?? classification.ai_category,
        severity: previous[classification.classification_id]?.severity ?? classification.ai_severity,
        priority: previous[classification.classification_id]?.priority ?? classification.ai_priority,
        notes: previous[classification.classification_id]?.notes ?? '',
        [field]: value
      }
    }))
  }

  async function handleClassificationReview(classification, reviewStatus) {
    const draft = classificationReviewDrafts[classification.classification_id] || {
      category: classification.ai_category,
      severity: classification.ai_severity,
      priority: classification.ai_priority,
      notes: ''
    }
    if (reviewStatus === 'corrected' && (!draft.category?.trim() || !draft.severity || !draft.priority)) {
      setClassificationRowsError('For a correction, provide category, severity, and priority.')
      return
    }
    setClassificationReviewBusy(String(classification.classification_id))
    setClassificationRowsError('')
    try {
      await apiRequest(`/cases/classifications/${classification.classification_id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          review_status: reviewStatus,
          final_category: reviewStatus === 'rejected' ? null : draft.category,
          final_severity: reviewStatus === 'rejected' ? null : draft.severity,
          final_priority: reviewStatus === 'rejected' ? null : draft.priority,
          review_notes: draft.notes || null
        })
      })
      await refreshClassifications()
    } catch (error) {
      setClassificationRowsError(error.message || 'Could not save officer review.')
    } finally {
      setClassificationReviewBusy('')
    }
  }

  async function toggleClassificationHistory(classificationId) {
    const key = String(classificationId)
    const nextOpen = !classificationHistoryOpen[key]
    setClassificationHistoryOpen(previous => ({ ...previous, [key]: nextOpen }))
    if (nextOpen && !classificationHistory[key]) {
      try {
        const rows = await apiRequest(`/cases/classifications/${classificationId}/history`)
        setClassificationHistory(previous => ({ ...previous, [key]: rows || [] }))
      } catch (error) {
        setClassificationRowsError(error.message || 'Could not load classification history.')
      }
    }
  }

  function handleAskAI(event) {
    event.preventDefault()
    const question = aiQuestion.trim()
    if (!question) return

    const answer = getDemoAnswer(question)
    setAiMessages(previous => [
      ...previous,
      { from: 'user', text: question },
      { from: 'ai', text: answer }
    ])
    setAiQuestion('')
  }

  function getDemoAnswer(question) {
    const q = question.toLowerCase()
    if (q.includes('pending')) return `There are ${stats.pending} pending cases in the current records.`
    if (q.includes('investigat')) return `There are ${stats.investigating} cases currently under investigation.`
    if (q.includes('closed')) return `There are ${stats.closed} closed cases in the current records.`
    if (q.includes('total') || q.includes('how many cases')) return `There are ${stats.total} registered cases in the current records.`
    const match = cases.find(c => q.includes(c.id.toLowerCase()))
    if (match) return `${match.id}: ${match.crimeType} reported at ${match.location} on ${match.date}. Current status: ${match.status}. Description: ${match.description}`
    return 'I can currently answer basic questions about the sample case records, such as total cases, pending cases, investigating cases, closed cases, or a specific case ID. Connect the AI backend to enable intelligent database-based answers.'
  }

  function exportReport() {
    const headers = ['Case ID', 'Crime Type', 'Location', 'Incident Date', 'Status', 'Description']
    const rows = cases.map(c => [c.id, c.crimeType, c.location, c.date, c.status, c.description])
    const csv = [headers, ...rows].map(row => row.map(value => `\"${String(value ?? '').replaceAll('\"', '\"\"')}\"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'crimetrack-crime-report.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  function renderReports() {
    return (
      <section className="panel data-panel">
        <div className="panel-heading">
          <div><h2>Crime Reports</h2><p>Overview of registered case records and their current status.</p></div>
          <div className="row-actions"><button className="secondary-button" onClick={exportReport}>Export CSV</button><button className="secondary-button" onClick={() => window.print()}>Print Report</button></div>
        </div>
        <div className="report-summary">
          <div><span>Total Cases</span><strong>{stats.total}</strong></div>
          <div><span>Pending</span><strong>{stats.pending}</strong></div>
          <div><span>Investigating</span><strong>{stats.investigating}</strong></div>
          <div><span>Closed</span><strong>{stats.closed}</strong></div>
        </div>
        <h3 className="subheading">Case Report Details</h3>
        {renderTable('cases')}
      </section>
    )
  }

  function renderAIPage() {
    return (
      <section className="panel ai-page" style={{ padding: 0, overflow: 'hidden', borderRadius: 20 }}>
        <div className="ai-page-heading" style={{ padding: '26px 30px', color: '#fff', background: 'linear-gradient(120deg, #172554, #315bea 65%, #7048c8)' }}>
          <div className="ai-avatar" style={{ width: 58, height: 58, display: 'grid', placeItems: 'center', borderRadius: 18, background: 'rgba(255,255,255,.18)', fontSize: 28 }}>🤖</div>
          <div><h2 style={{ color: '#fff', margin: 0 }}>CrimeTrack AI Assistant</h2><p style={{ color: 'rgba(255,255,255,.82)', margin: '6px 0 0' }}>AI-assisted incident classification and case-record assistance.</p></div>
          <span style={{ marginLeft: 'auto', padding: '7px 12px', borderRadius: 30, background: 'rgba(255,255,255,.16)', fontSize: 12 }}>● Local ML model</span>
        </div>
        <div style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <h2 style={{ margin: 0, color: '#172554' }}>AI Crime Classification</h2>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', background: '#dbeafe', padding: '5px 9px', borderRadius: 20 }}>TF-IDF + HYBRID REVIEW</span>
          </div>
          <p style={{ color: '#64748b', marginTop: 4 }}>Enter the reported incident details to receive an ML category candidate and review signals. Severity and priority must be assessed by an authorized officer.</p>
          <form onSubmit={handleCrimeClassification} style={{ display: 'grid', gap: 12 }}>
            <textarea value={classificationDescription} onChange={e => setClassificationDescription(e.target.value)} rows={6} maxLength={5000} placeholder="Describe what was reported: what happened, when, where, and any known impact..." style={{ width: '100%', resize: 'vertical', padding: 14, border: '1px solid #cbd5e1', borderRadius: 12, font: 'inherit', boxSizing: 'border-box' }} />
            <div style={{ display: 'grid', gap: 6 }}>
              <label htmlFor="classification-case" style={{ fontWeight: 700, color: '#334155' }}>Link to crime case (required to save)</label>
              <select id="classification-case" value={classificationCaseId} onChange={e => { setClassificationCaseId(e.target.value); setClassificationSaveMessage('') }} disabled={classificationSaving} style={{ width: '100%', padding: 12, border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff', color: '#172554' }}>
                <option value="">Select an existing crime case</option>
                {cases.map(c => <option key={c.databaseId} value={c.databaseId}>{c.id} — {c.crimeType}</option>)}
              </select>
              <small style={{ color: '#64748b' }}>Only Admin and Senior Officers can attach classifications to cases. Police Officers can view classifications for assigned cases.</small>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span style={{ color: '#64748b', fontSize: 12 }}>{classificationDescription.length}/5000 characters · Minimum 20</span>
              <button className="primary-button" type="submit" disabled={classificationBusy || classificationDescription.trim().length < 20}>{classificationBusy ? 'Analyzing incident...' : '✨ Classify Incident'}</button>
            </div>
          </form>
          {classificationError && <div role="alert" style={{ marginTop: 14, padding: 12, color: '#991b1b', background: '#fee2e2', borderRadius: 10 }}>{classificationError}</div>}
          {classificationResult && (
            <div style={{ marginTop: 20, padding: 20, border: '1px solid #dbeafe', borderRadius: 16, background: '#f8fbff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <h3 style={{ margin: 0, color: '#172554' }}>Classification suggestion</h3>
                <span style={{ fontSize: 11, fontWeight: 700, color: classificationResult.status === 'UNKNOWN_NEEDS_REVIEW' ? '#991b1b' : '#92400e', background: classificationResult.status === 'UNKNOWN_NEEDS_REVIEW' ? '#fee2e2' : '#fef3c7', padding: '6px 10px', borderRadius: 20 }}>{classificationResult.status === 'UNKNOWN_NEEDS_REVIEW' ? 'UNKNOWN / NEEDS REVIEW' : 'PENDING OFFICER REVIEW'}</span>
              </div>
              <h2 style={{ margin: '14px 0', color: '#1d4ed8' }}>{classificationResult.suggested_category || classificationResult.candidate_category_for_reviewer || classificationResult.category}</h2>
              <p style={{ color: '#475569', fontSize: 13 }}>Candidate category · Confidence score: {Math.round((classificationResult.confidence_score_calibrated_on_synthetic_cv || 0) * 100)}% · Training-text similarity: {Math.round((classificationResult.max_training_similarity || 0) * 100)}%</p>
              {classificationResult.unknown_reasons?.length > 0 && <ul style={{ color: '#991b1b', fontSize: 13 }}>{classificationResult.unknown_reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 14 }}>
                <label style={{ display: 'grid', gap: 6, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 13, color: '#334155', fontSize: 13 }}>Officer-assessed severity
                  <select value={classificationOfficerSeverity} onChange={e => setClassificationOfficerSeverity(e.target.value)} style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 8 }}>
                    <option value="">Select after review</option><option>Low</option><option>Medium</option><option>High</option><option>Critical</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 6, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 13, color: '#334155', fontSize: 13 }}>Officer-assessed priority
                  <select value={classificationOfficerPriority} onChange={e => setClassificationOfficerPriority(e.target.value)} style={{ padding: 10, border: '1px solid #cbd5e1', borderRadius: 8 }}>
                    <option value="">Select after review</option><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option>
                  </select>
                </label>
              </div>
              <h4 style={{ marginBottom: 6 }}>Reasoning</h4><p style={{ color: '#334155', lineHeight: 1.6 }}>{classificationResult.reasoning}</p>
              {classificationResult.indicators?.length > 0 && <><h4 style={{ marginBottom: 6 }}>Observed indicators</h4><ul>{classificationResult.indicators.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
              {classificationResult.information_needed?.length > 0 && <><h4 style={{ marginBottom: 6 }}>Information to verify</h4><ul>{classificationResult.information_needed.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
              <p style={{ marginTop: 16, padding: 12, borderRadius: 10, background: '#fff7ed', color: '#9a3412', fontSize: 12 }}>{classificationResult.disclaimer}</p>
              {['admin', 'senior_officer'].includes(currentRole) && <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
                <button type="button" className="primary-button" onClick={handleSaveClassification} disabled={classificationSaving || !classificationCaseId || !classificationOfficerSeverity || !classificationOfficerPriority}>{classificationSaving ? 'Saving to case...' : 'Save Classification to Selected Case'}</button>
                {classificationSaveMessage && <p role="status" style={{ margin: 0, padding: 10, borderRadius: 9, background: '#eff6ff', color: '#1e40af' }}>{classificationSaveMessage}</p>}
              </div>}
              <button type="button" className="secondary-button" onClick={() => { setClassificationResult(null); setClassificationDescription(''); setClassificationError(''); setClassificationOfficerSeverity(''); setClassificationOfficerPriority('') }}>Clear result</button>
            </div>
          )}
        </div>
        <div style={{ borderTop: '1px solid #e2e8f0', padding: '22px 24px', background: '#fff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div><h3 style={{ margin: 0, color: '#172554' }}>Saved Classifications & Officer Review</h3><p style={{ margin: '5px 0 0', color: '#64748b', fontSize: 13 }}>Case-linked ML category candidates, officer decisions, and review history.</p></div>
            <button type="button" className="secondary-button" onClick={refreshClassifications} disabled={classificationRowsLoading}>{classificationRowsLoading ? 'Refreshing...' : 'Refresh records'}</button>
          </div>
          {classificationRowsError && <p role="alert" style={{ color: '#991b1b', background: '#fee2e2', padding: 10, borderRadius: 8 }}>{classificationRowsError}</p>}
          {classificationRowsLoading && <p className="helper-text">Loading saved classifications...</p>}
          {!classificationRowsLoading && classificationRows.length === 0 && <p className="helper-text" style={{ marginTop: 14 }}>No saved classifications yet. Classify an incident and save it to a case to begin the review workflow.</p>}
          <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
            {classificationRows.map(item => {
              const draft = classificationReviewDrafts[item.classification_id] || { category: item.ai_category, severity: item.ai_severity, priority: item.ai_priority, notes: '' }
              const canReview = ['admin', 'senior_officer'].includes(currentRole)
              const statusLabel = (item.review_status || 'pending_review').replaceAll('_', ' ')
              return <article key={item.classification_id} style={{ border: '1px solid #dbe4f0', borderRadius: 14, padding: 16, background: '#f9fbff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                  <div><strong style={{ color: '#172554' }}>Classification #{item.classification_id} · {item.case_number || `Case #${item.case_id}`}</strong><p style={{ margin: '4px 0', color: '#64748b', fontSize: 12 }}>{item.case_title || ''} · {item.created_at ? new Date(item.created_at).toLocaleString() : ''}</p></div>
                  <span style={{ textTransform: 'capitalize', fontSize: 11, fontWeight: 800, padding: '6px 9px', borderRadius: 20, background: item.review_status === 'approved' || item.review_status === 'corrected' ? '#dcfce7' : item.review_status === 'rejected' ? '#fee2e2' : '#fef3c7', color: item.review_status === 'approved' || item.review_status === 'corrected' ? '#166534' : item.review_status === 'rejected' ? '#991b1b' : '#92400e' }}>{statusLabel}</span>
                </div>
                <h3 style={{ color: '#1d4ed8', margin: '10px 0' }}>{item.ai_category}</h3>
                <p style={{ margin: '4px 0', color: '#475569', fontSize: 13 }}>Officer-assessed severity <strong>{item.ai_severity}</strong> · Priority <strong>{item.ai_priority}</strong></p>
                {item.review_status === 'approved' || item.review_status === 'corrected' ? <p style={{ margin: '8px 0', color: '#166534', fontSize: 13 }}>Officer decision: <strong>{item.final_category}</strong> · Severity <strong>{item.final_severity}</strong> · Priority <strong>{item.final_priority}</strong></p> : null}
                <p style={{ color: '#334155', lineHeight: 1.5, margin: '8px 0' }}>{item.ai_reasoning}</p>
                {item.review_notes && <p style={{ padding: 10, background: '#fff', borderRadius: 8, color: '#475569', fontSize: 13 }}><strong>Review notes:</strong> {item.review_notes}</p>}
                {canReview && item.review_status === 'pending_review' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 9, marginTop: 12 }}>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#475569' }}>Final category<input value={draft.category} onChange={e => updateClassificationDraft(item, 'category', e.target.value)} /></label>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#475569' }}>Final severity<select value={draft.severity} onChange={e => updateClassificationDraft(item, 'severity', e.target.value)}><option>Low</option><option>Medium</option><option>High</option><option>Critical</option></select></label>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#475569' }}>Final priority<select value={draft.priority} onChange={e => updateClassificationDraft(item, 'priority', e.target.value)}><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select></label>
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#475569', gridColumn: '1 / -1' }}>Review notes<textarea rows={2} value={draft.notes} onChange={e => updateClassificationDraft(item, 'notes', e.target.value)} placeholder="Optional reason for approval or correction" /></label>
                  <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="primary-button" disabled={classificationReviewBusy === String(item.classification_id)} onClick={() => handleClassificationReview(item, 'approved')}>Approve AI suggestion</button>
                    <button type="button" className="secondary-button" disabled={classificationReviewBusy === String(item.classification_id)} onClick={() => handleClassificationReview(item, 'corrected')}>Save correction</button>
                    <button type="button" className="secondary-button" disabled={classificationReviewBusy === String(item.classification_id)} onClick={() => handleClassificationReview(item, 'rejected')}>Reject suggestion</button>
                  </div>
                </div>}
                <div style={{ marginTop: 12 }}>
                  <button type="button" className="secondary-button" onClick={() => toggleClassificationHistory(item.classification_id)}>{classificationHistoryOpen[String(item.classification_id)] ? 'Hide history' : 'View history'}</button>
                  {classificationHistoryOpen[String(item.classification_id)] && <div style={{ marginTop: 10, padding: 10, background: '#fff', borderRadius: 9 }}>
                    {(classificationHistory[String(item.classification_id)] || []).length === 0 ? <p className="helper-text">No history events.</p> : (classificationHistory[String(item.classification_id)] || []).map(event => <p key={event.review_id} style={{ margin: '6px 0', fontSize: 12, color: '#475569' }}><strong>{event.event_type}</strong> · {event.created_at ? new Date(event.created_at).toLocaleString() : ''}{event.notes ? ` — ${event.notes}` : ''}</p>)}
                  </div>}
                </div>
              </article>
            })}
          </div>
        </div>
        <div style={{ borderTop: '1px solid #e2e8f0', padding: '20px 24px 8px', background: '#f7f9ff' }}>
          <h3 style={{ marginTop: 0 }}>Case Records Assistant</h3>
          <p style={{ color: '#64748b', fontSize: 13 }}>Quick answers based on the case records currently loaded in this session.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
            {['How many total cases?', 'Show pending cases', 'Cases under investigation', 'How many cases are closed?'].map(prompt => <button key={prompt} type="button" className="secondary-button" style={{ borderRadius: 20, fontSize: 12 }} onClick={() => setAiQuestion(prompt)}>{prompt}</button>)}
          </div>
        </div>
        <div className="chat-area" style={{ minHeight: 160, maxHeight: 300, padding: '18px 26px', background: '#f7f9ff' }}>
          {aiMessages.map((message, index) => <div className={`chat-message ${message.from}`} key={index} style={{ borderRadius: 16, padding: '12px 15px', maxWidth: '78%', boxShadow: '0 5px 18px rgba(30,50,100,.06)' }}><span>{message.from === 'ai' ? '🤖 CrimeTrack Assistant' : '👤 You'}</span><p>{message.text}</p></div>)}
        </div>
        <form className="chat-form" onSubmit={handleAskAI} style={{ margin: 18, padding: 10, borderRadius: 16, border: '1px solid #dce5f5', boxShadow: '0 5px 20px rgba(30,50,100,.05)' }}>
          <input value={aiQuestion} onChange={e => setAiQuestion(e.target.value)} placeholder="Ask about cases, status, or a case number..." aria-label="Ask the case records assistant" />
          <button className="primary-button" type="submit" disabled={!aiQuestion.trim()}>Send ↑</button>
        </form>
        <p className="helper-text" style={{ padding: '0 24px 18px', margin: 0 }}>Classification is an AI suggestion only. Verify all results before using them in case records.</p>
      </section>
    )
  }

  function renderSettings() {
    return (
      <section className="panel settings-panel">
        <h2>Application Settings</h2>
        <p>Manage your CrimeTrack account and registrations.</p>
        <div className="settings-item"><div><strong>Application</strong><span>Crime Report Management System</span></div><span className="settings-value">CrimeTrack</span></div>
        <div className="settings-item"><div><strong>Signed-in account</strong><span>{currentUser?.email || 'Authenticated user'}</span></div><span className="settings-value">{roleAccess[currentRole].label}</span></div>
        {currentRole === 'admin' && <>
          <div className="approval-panel">
            <div className="panel-heading"><div><h2>Pending Registrations</h2><p>Review police officer account requests.</p></div><button className="secondary-button" onClick={loadPendingApprovals}>Refresh</button></div>
            {approvalRows.length === 0 ? <p className="empty-state">No pending registrations. Click Refresh to check again.</p> : approvalRows.map(user => <div className="approval-row" key={user.id}>
              <div><strong>{user.full_name || 'Name not provided'}</strong><span>{user.email}</span><small>Requested role: Police Officer</small></div>
              <div className="approval-actions"><button className="approve-button" onClick={() => updateApproval(user.id, true)}>Approve</button><button className="reject-button" onClick={() => updateApproval(user.id, false)}>Reject</button></div>
            </div>)}
          </div>
          <div className="approval-panel role-management-panel">
            <div className="panel-heading"><div><h2>Manage User Roles</h2><p>Promote an approved Police Officer to Senior Officer or change them back.</p></div><button className="secondary-button" onClick={loadManagedUsers}>Refresh</button></div>
            {managedUsers.length === 0 ? <p className="empty-state">Click Refresh to load registered users.</p> : managedUsers.map(user => (
              <div className="approval-row" key={user.id}>
                <div><strong>{user.full_name || 'Name not provided'}</strong><span>{user.email}</span><small>Account: {user.approval_status || 'unknown'} · {user.is_active ? 'Active' : 'Inactive'}</small></div>
                <div className="approval-actions role-edit-actions">
                  {user.role === 'admin' ? <span className="settings-value">Administrator</span> : <>
                    <select aria-label={`Role for ${user.email}`} value={roleSelections[user.id] || user.role} onChange={e => setRoleSelections(prev => ({ ...prev, [user.id]: e.target.value }))}>
                      <option value="police_officer">Police Officer</option>
                      <option value="senior_officer">Senior Officer</option>
                    </select>
                    <button className="approve-button" disabled={roleUpdateBusy === user.id || roleSelections[user.id] === user.role} onClick={() => updateUserRole(user.id)}>{roleUpdateBusy === user.id ? 'Saving…' : 'Update Role'}</button>
                  </>}
                </div>
              </div>
            ))}
          </div>
        </>}
        <div className="notice">Account approval is managed through Supabase. Only administrators can approve or reject registrations.</div>
      </section>
    )
  }

  function renderAssignmentModal() {
    if (!assignmentModal) return null

    const activeAssignments = caseAssignments.filter(item => item.is_active)
    const assignedIds = new Set(activeAssignments.map(item => item.officer_id))
    const eligibleOfficers = officerDirectory.filter(officer =>
      officer.roleLabel === 'Police Officer' &&
      (currentRole === 'admin' || officer.departmentId === currentDepartmentId) &&
      !assignedIds.has(officer.id)
    )

    return (
      <div className="modal-overlay" onMouseDown={e => {
        if (e.target === e.currentTarget && !assignmentBusy) closeAssignmentModal()
      }}>
        <div className="modal-card" role="dialog" aria-modal="true">
          <div className="modal-header">
            <div>
              <h2>Assign Officers</h2>
              <p>{assignmentModal.id} · {assignmentModal.crimeType}</p>
            </div>
            <button className="modal-close" type="button" onClick={closeAssignmentModal} aria-label="Close">×</button>
          </div>

          <div className="modal-body">
            {assignmentError && <p className="auth-message">{assignmentError}</p>}
            {assignmentBusy && <p className="helper-text">Loading or saving assignments…</p>}

            <form onSubmit={submitOfficerAssignment}>
              <div className="form-field">
                <label htmlFor="assignment-officer">Select police officer</label>
                <select
                  id="assignment-officer"
                  value={assignmentOfficerId}
                  onChange={e => setAssignmentOfficerId(e.target.value)}
                  disabled={assignmentBusy}
                  required
                >
                  <option value="">Choose an officer</option>
                  {eligibleOfficers.map(officer => (
                    <option key={officer.id} value={officer.id}>
                      {officer.name} · {officer.email}
                    </option>
                  ))}
                </select>
                {eligibleOfficers.length === 0 && (
                  <small className="helper-text">No unassigned, approved police officers were found in your department.</small>
                )}
              </div>
              <button className="primary-button" type="submit" disabled={assignmentBusy || !assignmentOfficerId}>
                {assignmentBusy ? 'Please wait…' : 'Assign Officer'}
              </button>
            </form>

            <h3 className="subheading">Currently Assigned Officers</h3>
            {activeAssignments.length === 0 ? (
              <p className="empty-state">No officers are currently assigned to this case.</p>
            ) : activeAssignments.map(item => {
              const officer = officerDirectory.find(person => person.id === item.officer_id)
              const displayName = item.profiles?.full_name || officer?.name || item.officer_id
              const displayEmail = item.profiles?.email || officer?.email || ''
              return (
                <div className="approval-row" key={item.assignment_id}>
                  <div>
                    <strong>{displayName}</strong>
                    <span>{displayEmail}</span>
                    <small>Assigned: {item.assigned_at ? new Date(item.assigned_at).toLocaleString() : '—'}</small>
                  </div>
                  {['admin', 'senior_officer'].includes(currentRole) && (
                    <button
                      className="reject-button"
                      type="button"
                      disabled={assignmentBusy}
                      onClick={() => removeOfficerAssignment(item.assignment_id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <div className="modal-footer">
            <button className="secondary-button" type="button" onClick={closeAssignmentModal}>Close</button>
          </div>
        </div>
      </div>
    )
  }

  function renderModal() {
    if (!modal) return null
    const { entity, mode, record } = modal
    const config = configs[entity]
    if (mode === 'notes') {
      const canWriteNotes = currentRole === 'police_officer'
      return (
        <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) closeModal() }}>
          <div className="modal-card" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div><h2>Investigation Notes</h2><p>{record?.id} · {record?.crimeType}</p></div>
              <button className="modal-close" type="button" onClick={closeModal} aria-label="Close">×</button>
            </div>
            <div className="modal-body">
              {notesLoading && <p className="helper-text">Loading investigation history…</p>}
              {notesError && <p className="auth-message">{notesError}</p>}
              {!notesLoading && investigationNotes.length === 0 && <p className="empty-state">No investigation notes have been added yet.</p>}
              <div className="investigation-history">
                {investigationNotes.map(note => (
                  <article className="panel" key={note.update_id}>
                    <strong>{note.profiles?.full_name || note.profiles?.email || 'Police Officer'}</strong>
                    <small>{note.created_at ? new Date(note.created_at).toLocaleString() : ''}</small>
                    <p>{note.notes}</p>
                  </article>
                ))}
              </div>
              {canWriteNotes && (
                <form onSubmit={handleSaveInvestigationNote}>
                  <div className="form-field full-width">
                    <label htmlFor="investigation-note">Add investigation note</label>
                    <textarea id="investigation-note" rows="4" maxLength={5000} required value={investigationNoteText} onChange={e => setInvestigationNoteText(e.target.value)} placeholder="Enter investigation findings, actions taken, or follow-up details…" />
                  </div>
                  <div className="modal-footer">
                    <button className="secondary-button" type="button" onClick={closeModal}>Close</button>
                    <button className="primary-button" type="submit" disabled={notesSaving || !investigationNoteText.trim()}>{notesSaving ? 'Saving…' : 'Save Note'}</button>
                  </div>
                </form>
              )}
              {!canWriteNotes && <div className="modal-footer"><button className="secondary-button" type="button" onClick={closeModal}>Close</button></div>}
            </div>
          </div>
        </div>
      )
    }
    const isStatusUpdate = mode === 'status'
    const readOnly = mode === 'view' || entity === 'officers'
    const title = isStatusUpdate ? 'Update Assigned Case Status' : entity === 'officers' ? 'Officer Account Details' : mode === 'add' ? `Register New ${config.title}` : mode === 'edit' ? `Edit ${config.title}` : `View ${config.title} Details`

    return (
      <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) closeModal() }}>
        <div className="modal-card" role="dialog" aria-modal="true">
          <div className="modal-header">
            <div><h2>{title}</h2><p>{readOnly ? 'Review the saved information.' : `Enter the ${config.singular.toLowerCase()} information below.`}</p></div>
            <button className="modal-close" type="button" onClick={closeModal} aria-label="Close">×</button>
          </div>

          <form onSubmit={isStatusUpdate ? handleUpdateAssignedStatus : handleSave}>
            <div className="modal-body">
              {mode !== 'add' && (
                <div className="form-field full-width">
                  <label>Record ID</label>
                  <input value={record.id} readOnly />
                </div>
              )}
              <div className="form-grid">
                {config.fields.filter(field => !isStatusUpdate || field.name === 'status').map(field => (
                  <div className={`form-field ${field.full ? 'full-width' : ''}`} key={field.name}>
                    <label htmlFor={field.name}>{field.label}</label>
                    {field.type === 'caseSelect' ? (
                      <select id={field.name} value={formData[field.name] || ''} disabled={readOnly} required={!readOnly} onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}>
                        <option value="">Select linked crime case</option>
                        {(currentRole === 'police_officer' ? myAssignedCases : cases).map(c => <option key={c.databaseId} value={c.databaseId}>{c.id} — {c.crimeType}</option>)}
                      </select>
                    ) : field.type === 'select' ? (
                      <select
                        id={field.name}
                        value={formData[field.name] || ''}
                        disabled={readOnly}
                        required={!readOnly}
                        onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                      >
                        <option value="">Select {field.label.toLowerCase()}</option>
                        {field.options.map(option => <option key={option} value={option}>{option}</option>)}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        id={field.name}
                        rows="4"
                        value={formData[field.name] || ''}
                        placeholder={field.placeholder}
                        readOnly={readOnly}
                        required={!readOnly}
                        onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                      />
                    ) : (
                      <input
                        id={field.name}
                        type={field.type || 'text'}
                        value={formData[field.name] || ''}
                        placeholder={field.placeholder}
                        readOnly={readOnly}
                        required={!readOnly}
                        min={field.type === 'number' ? '0' : undefined}
                        maxLength={field.type === 'tel' ? 10 : undefined}
                        onChange={e => setFormData({ ...formData, [field.name]: e.target.value })}
                      />
                    )}
                  </div>
                ))}
              </div>
              {entity === 'cases' && mode === 'view' && (
                <>
                  <section className="panel" style={{ marginTop: 16, padding: 14 }}>
                    <h3>People linked to this case</h3>
                    {persons.filter(person => Number(person.case_id) === Number(record.databaseId)).length === 0 ? <p className="helper-text">No persons linked to this case.</p> : persons.filter(person => Number(person.case_id) === Number(record.databaseId)).map(person => <p key={person.person_id}><strong>{person.name}</strong> — {person.role} {person.phone ? ` · ${person.phone}` : ''}</p>)}
                  </section>
                  <section className="panel" style={{ marginTop: 16, padding: 14 }}>
                    <h3>AI Classification Records</h3>
                    {classificationRows.filter(item => Number(item.case_id) === Number(record.databaseId)).length === 0 ? <p className="helper-text">No AI classifications have been saved for this case.</p> : classificationRows.filter(item => Number(item.case_id) === Number(record.databaseId)).map(item => <div key={item.classification_id} style={{ padding: 10, marginTop: 8, borderRadius: 9, background: '#f8fbff' }}><strong>{item.ai_category}</strong> · {item.review_status?.replaceAll('_', ' ')}<p style={{ margin: '5px 0', fontSize: 13 }}>AI severity: {item.ai_severity} · AI priority: {item.ai_priority}</p>{item.final_category && <p style={{ margin: '5px 0', color: '#166534', fontSize: 13 }}>Officer decision: {item.final_category} · {item.final_severity} · {item.final_priority}</p>}</div>)}
                  </section>
                </>
              )}
            </div>

            <div className="modal-footer">
              <button className="secondary-button" type="button" onClick={closeModal}>{readOnly ? 'Close' : 'Cancel'}</button>
              {!readOnly && <button className="primary-button" type="submit">{isStatusUpdate ? 'Update Status' : `Save ${config.singular}`}</button>}
            </div>
          </form>
        </div>
      </div>
    )
  }

  async function handleLogin(event) {
    event.preventDefault()
    setAuthError('')
    setAuthBusy(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: authForm.email.trim(), password: authForm.password })
      if (error) throw error
      const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', data.user.id).single()
      if (profileError || !profile) {
        await supabase.auth.signOut()
        throw new Error('Your user profile was not found. Contact the administrator.')
      }
      if (profile.approval_status !== 'approved' || profile.is_active !== true) {
        await supabase.auth.signOut()
        throw new Error(profile.approval_status === 'rejected' ? 'Your registration was rejected. Contact the administrator.' : 'Your account is awaiting administrator approval.')
      }
      setCurrentUser(data.user)
      setCurrentDepartmentId(profile.department_id ?? null)
      setCurrentRole(profile.role)
      setIsAuthenticated(true)
      setActivePage('Dashboard')
      setAuthForm({ name: '', email: '', password: '', confirmPassword: '' })
    } catch (error) { setAuthError(error.message || 'Login failed.') }
    finally { setAuthBusy(false) }
  }

  async function handleRegister(event) {
    event.preventDefault()
    setAuthError('')
    if (authForm.password.length < 6) return setAuthError('Password must contain at least 6 characters.')
    if (authForm.password !== authForm.confirmPassword) return setAuthError('Passwords do not match.')
    setAuthBusy(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: authForm.email.trim(), password: authForm.password,
        options: { data: { full_name: authForm.name.trim() } }
      })
      if (error) throw error
      if (!data.user) throw new Error('Registration could not be completed.')
      if (!data.session) throw new Error('Account created. Disable email confirmation in Supabase Authentication settings, then sign in after registration is completed.')
      const { error: insertError } = await supabase.from('profiles').insert({
        id: data.user.id, full_name: authForm.name.trim(), email: authForm.email.trim(),
        role: 'police_officer', approval_status: 'pending', is_active: false
      })
      if (insertError) throw insertError
      await supabase.auth.signOut()
      setAuthPage('login')
      setAuthForm({ name: '', email: '', password: '', confirmPassword: '' })
      setAuthError('Registration submitted successfully. Please wait for administrator approval before logging in.')
    } catch (error) { setAuthError(error.message || 'Registration failed.') }
    finally { setAuthBusy(false) }
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    setIsAuthenticated(false)
    setCurrentUser(null)
    setCurrentDepartmentId(null)
    setCases([])
    setAuthPage('login')
    setAuthForm({ name: '', email: '', password: '', confirmPassword: '' })
  }

  useEffect(() => {
    if (!isAuthenticated) return
    if (currentRole === 'admin' && activePage === 'Settings') { loadPendingApprovals(); loadManagedUsers() }
    if (activePage === 'Officers') loadOfficerDirectory()
  }, [isAuthenticated, currentRole, activePage])

  if (!isAuthenticated) {
    return (
      <div className="auth-screen">
        <div className="auth-shell">
          <section className="auth-visual" aria-label="CrimeTrack platform information">
            <div className="auth-visual-top">
              <div className="auth-logo-mark" aria-hidden="true">
                <svg viewBox="0 0 48 48" fill="none">
                  <path d="M24 4L40 10V22C40 32 33 40 24 44C15 40 8 32 8 22V10L24 4Z"
                    stroke="currentColor" strokeWidth="2.5" />
                  <path d="M17 24L22 29L32 18" stroke="currentColor" strokeWidth="2.8"
                    strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span className="auth-brand-name">CrimeTrack</span>
            </div>

            <div className="auth-visual-content">
              <span className="auth-eyebrow">CRIME REPORT MANAGEMENT SYSTEM</span>
              <h1>Clarity for every case.<br /><span>Confidence in every step.</span></h1>
              <p>
                A unified workspace to manage incident reports, coordinate
                investigations and support informed decisions.
              </p>

              <div className="auth-feature-list">
                <div className="auth-feature">
                  <span className="auth-feature-icon">01</span>
                  <div>
                    <strong>Centralized case management</strong>
                    <small>Keep reports and investigation updates organized.</small>
                  </div>
                </div>
                <div className="auth-feature">
                  <span className="auth-feature-icon">02</span>
                  <div>
                    <strong>Role-based workspaces</strong>
                    <small>Access tools according to your assigned role.</small>
                  </div>
                </div>
                <div className="auth-feature">
                  <span className="auth-feature-icon">03</span>
                  <div>
                    <strong>AI-assisted classification</strong>
                    <small>Review ML suggestions with an authorized officer.</small>
                  </div>
                </div>
              </div>
            </div>

            <div className="auth-visual-footer">
              <span className="auth-live-dot" />
              <span>Authorized personnel access</span>
              <span className="auth-footer-divider">•</span>
              <span>CrimeTrack Platform</span>
            </div>
          </section>

          <section className="auth-form-side">
            <div className="auth-form-container">
              <div className="auth-mobile-brand">
                <div className="auth-logo-mark" aria-hidden="true">✓</div>
                <strong>CrimeTrack</strong>
              </div>

              <div className="auth-heading">
                <span className="auth-heading-label">
                  {authPage === 'login' ? 'WELCOME BACK' : 'GET STARTED'}
                </span>
                <h2>{authPage === 'login' ? 'Sign in to your account' : 'Create your account'}</h2>
                <p>
                  {authPage === 'login'
                    ? 'Enter your credentials to access your workspace.'
                    : 'Register as a police officer to request platform access.'}
                </p>
              </div>

              <div className="auth-tabs" role="tablist" aria-label="Authentication options">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authPage === 'login'}
                  className={authPage === 'login' ? 'selected' : ''}
                  onClick={() => { setAuthPage('login'); setAuthError('') }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authPage === 'register'}
                  className={authPage === 'register' ? 'selected' : ''}
                  onClick={() => { setAuthPage('register'); setAuthError('') }}
                >
                  Register
                </button>
              </div>

              <form className="auth-form" onSubmit={authPage === 'login' ? handleLogin : handleRegister}>
                {authPage === 'register' && (
                  <label>
                    Full name
                    <input
                      required
                      autoComplete="name"
                      value={authForm.name}
                      onChange={e => setAuthForm({ ...authForm, name: e.target.value })}
                      placeholder="Enter your full name"
                    />
                  </label>
                )}

                <label>
                  Email address
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={authForm.email}
                    onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
                    placeholder="name@example.com"
                  />
                </label>

                <label>
                  Password
                  <input
                    required
                    type="password"
                    minLength="6"
                    autoComplete={authPage === 'login' ? 'current-password' : 'new-password'}
                    value={authForm.password}
                    onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
                    placeholder="Enter your password"
                  />
                </label>

                {authPage === 'register' && (
                  <label>
                    Confirm password
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      value={authForm.confirmPassword}
                      onChange={e => setAuthForm({ ...authForm, confirmPassword: e.target.value })}
                      placeholder="Re-enter your password"
                    />
                  </label>
                )}

                {authError && (
                  <div className="auth-message" role="alert">
                    <span className="auth-error-icon">!</span>
                    <span>{authError}</span>
                  </div>
                )}

                <button className="primary-button auth-submit" type="submit" disabled={authBusy}>
                  <span>
                    {authBusy
                      ? 'Please wait…'
                      : authPage === 'login'
                        ? 'Sign in to CrimeTrack'
                        : 'Submit registration'}
                  </span>
                  {!authBusy && <span className="auth-submit-arrow" aria-hidden="true">→</span>}
                </button>
              </form>

              <div className="auth-security-note">
                <span className="auth-lock-icon" aria-hidden="true">✓</span>
                <p>Secure access for authorized personnel. Account access is managed by your administrator.</p>
              </div>

              <p className="auth-footnote">
                {authPage === 'register'
                  ? 'New registrations are submitted as Police Officer accounts and require administrator approval.'
                  : 'Sign in using an account approved by your administrator.'}
              </p>
            </div>
          </section>
        </div>
      </div>
    )
  }

  const safeActivePage = roleAccess[currentRole].pages.includes(activePage) ? activePage : 'Dashboard'

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span>🚔</span><h2>CrimeTrack</h2></div>
        <p className="menu-title">MAIN MENU</p>
        <nav>
          {visibleMenuItems.map(item => (
            <button
              key={item.name}
              className={activePage === item.name ? 'active' : ''}
              onClick={() => { setActivePage(item.name); setSearch(''); setStatusFilter('All') }}
            >
              <span className="menu-icon">{item.icon}</span>{item.name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">Crime Report Management</div>
      </aside>

      <main className="main">
        <header className="top-header">
          <div><h1>{activePage}</h1><p>Welcome to Crime Report Management System · {roleAccess[currentRole].label} workspace</p></div>
          <div className="header-role-controls">
            <span className="demo-mode-label">{roleAccess[currentRole].label}</span>
            <button className="logout-button" onClick={handleLogout}>Logout</button>
          </div>
        </header>

        {safeActivePage === 'Dashboard' && renderDashboard()}
        {safeActivePage === 'Crime Cases' && renderEntityPage('cases')}
        {safeActivePage === 'Officers' && renderEntityPage('officers')}
        {safeActivePage === 'Persons' && renderEntityPage('persons')}
        {safeActivePage === 'Reports' && renderReports()}
        {safeActivePage === 'AI Assistant' && renderAIPage()}
        {safeActivePage === 'Settings' && renderSettings()}
      </main>

      {renderModal()}
      {renderAssignmentModal()}
    </div>
  )
}

export default App
