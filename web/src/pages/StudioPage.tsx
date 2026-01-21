import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../api/client'
import type { Parameter, RenderFile } from '../api/types'
import ModelViewer from '../components/ModelViewer'
import PreviewPane from '../components/PreviewPane'
import ParameterPanel from '../components/ParameterPanel'
import CodePanel from '../components/CodePanel'
import ChatPanel from '../components/ChatPanel'
import { useGenerationStream } from '../hooks/useGenerationStream'
import { saveChatHistory, loadChatHistory, clearChatHistory } from '../utils/chatPersistence'

export default function StudioPage() {
  const { user, logout } = useAuth()
  
  // Code and model state
  const [code, setCode] = useState('')
  const [currentModelId, setCurrentModelId] = useState<string | null>(null)
  const [parameters, setParameters] = useState<Parameter[]>([])
  const [modelData, setModelData] = useState<string | null>(null)
  const [renderFiles, setRenderFiles] = useState<RenderFile[]>([])
  const [rendering, setRendering] = useState(false)
  const [error, setError] = useState('')
  const [showCode, setShowCode] = useState(false)
  
  // Approve dialog state
  const [showApproveDialog, setShowApproveDialog] = useState(false)
  const [approveDescription, setApproveDescription] = useState('')
  const [approveTags, setApproveTags] = useState('')

  // Callbacks for the generation stream hook
  const handleModelUpdate = useCallback((imageData: string) => {
    // Update the model viewer with the latest rendered image
    setModelData(imageData)
  }, [])

  const handleParametersUpdate = useCallback((newParameters: Parameter[]) => {
    setParameters(newParameters)
  }, [])

  // Use the generation stream hook
  const {
    messages,
    status,
    sessionId,
    error: streamError,
    intermediateModel,
    progress,
    startGeneration,
    sendMessage,
    clearMessages,
  } = useGenerationStream({
    onModelUpdate: handleModelUpdate,
    onParametersUpdate: handleParametersUpdate,
  })

  // Load chat history on mount
  useEffect(() => {
    const savedHistory = loadChatHistory()
    if (savedHistory && savedHistory.messages.length > 0) {
      // Note: We can't restore messages directly to the hook state
      // This would require the hook to accept initial messages
      // For now, we just clear any stale history
      // In a full implementation, we'd need to modify the hook
    }
  }, [])

  // Save chat history when messages change
  useEffect(() => {
    if (messages.length > 0) {
      saveChatHistory(messages, sessionId)
    }
  }, [messages, sessionId])

  // Track the last rendered code to avoid duplicate renders
  const [lastRenderedCode, setLastRenderedCode] = useState<string | null>(null)

  // Update code and trigger render for both intermediate iterations and final completion
  useEffect(() => {
    if (messages.length === 0) return

    // First check for complete message (highest priority)
    const completeMessage = [...messages].reverse().find(m => m.type === 'agent-complete')
    if (completeMessage && completeMessage.type === 'agent-complete') {
      const newCode = completeMessage.code
      if (newCode && newCode !== lastRenderedCode) {
        setCode(newCode)
        setLastRenderedCode(newCode)
        renderModel(newCode)
      }
      return
    }

    // If no complete message, check for the latest successful iteration
    const successfulIteration = [...messages].reverse().find(
      m => m.type === 'agent-iteration' && m.validation.success && m.code
    )
    if (successfulIteration && successfulIteration.type === 'agent-iteration') {
      const newCode = successfulIteration.code
      if (newCode && newCode !== lastRenderedCode) {
        setCode(newCode)
        setLastRenderedCode(newCode)
        // Render intermediate results to show progress
        renderModel(newCode)
      }
    }
  }, [messages, lastRenderedCode])

  // Handle starting a new generation
  const handleStartGeneration = useCallback((prompt: string, referenceUrl?: string) => {
    setError('')
    startGeneration(prompt, referenceUrl)
  }, [startGeneration])

  // Handle sending a steering message
  const handleSendMessage = useCallback((content: string) => {
    sendMessage(content)
  }, [sendMessage])

  // Handle new chat
  const handleNewChat = useCallback(() => {
    clearMessages()
    clearChatHistory()
    setCode('')
    setParameters([])
    setModelData(null)
    setRenderFiles([])
    setError('')
    setCurrentModelId(null)
    setLastRenderedCode(null)
  }, [clearMessages])

  // Render model from code
  const renderModel = async (codeToRender: string) => {
    setRendering(true)
    try {
      const response = await api.render(codeToRender)
      if (response.success && response.files.length > 0) {
        setRenderFiles(response.files)
        const stlFile = response.files.find(f => f.filename.endsWith('.stl'))
        setModelData(stlFile?.content || response.files[0].content)
      } else {
        setError(response.message || 'Render failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Render failed')
    } finally {
      setRendering(false)
    }
  }

  const handleParameterChange = async (name: string, value: number) => {
    const updatedParams = parameters.map(p =>
      p.name === name ? { ...p, value } : p
    )
    setParameters(updatedParams)

    const updatedCode = code.replace(
      new RegExp(`(${name}\\s*=\\s*)[\\d.]+`),
      `$1${value}`
    )
    setCode(updatedCode)
    await renderModel(updatedCode)
  }

  const handleApproveExample = async () => {
    if (!currentModelId || !approveDescription.trim()) return
    
    try {
      const tags = approveTags.split(',').map(t => t.trim()).filter(Boolean)
      await api.approveExample(currentModelId, approveDescription, tags)
      setShowApproveDialog(false)
      setApproveDescription('')
      setApproveTags('')
      alert('Example approved successfully!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve example')
    }
  }

  const handleExport = (file: RenderFile) => {
    const binary = atob(file.content)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }

    const blob = new Blob([bytes], { type: 'application/octet-stream' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.filename
    a.click()
    URL.revokeObjectURL(url)
  }

  // Combine errors from stream and local state
  const displayError = streamError || error

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <h1 className="text-xl font-bold text-gray-900">Chat3D</h1>
            <nav className="flex space-x-4">
              <Link to="/" className="text-gray-600 hover:text-gray-900">Home</Link>
              {user?.role === 'ADMIN' && (
                <Link to="/admin" className="text-gray-600 hover:text-gray-900">Admin</Link>
              )}
            </nav>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-sm text-gray-600">{user?.email}</span>
            <button
              onClick={logout}
              className="text-sm text-gray-600 hover:text-gray-900"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Main content - Responsive layout */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6">
        {displayError && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-6">
            {displayError}
          </div>
        )}

        {/* Chat and Viewport Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Chat Panel - Left side */}
          <div className="h-[600px]">
            <ChatPanel
              messages={messages}
              status={status}
              onSendMessage={handleSendMessage}
              onStartGeneration={handleStartGeneration}
              onNewChat={handleNewChat}
              disabled={rendering}
            />
          </div>

          {/* 3D Viewport and Parameters - Right side */}
          <div className="flex flex-col gap-6">
            {/* 3D Viewport */}
            <div className="bg-white rounded-lg shadow overflow-hidden flex-1">
              <div className="h-80 lg:h-[350px]">
                {status === 'streaming' || status === 'connecting' ? (
                  // Use PreviewPane during generation to show intermediate models and progress
                  <PreviewPane
                    modelImages={intermediateModel?.images}
                    isGenerating={status === 'streaming' || status === 'connecting'}
                    currentIteration={progress?.currentIteration ?? intermediateModel?.iteration ?? 1}
                    maxIterations={progress?.maxIterations ?? 10}
                    phase={progress?.phase ?? 'validating'}
                    visualScore={progress?.visualScore ?? intermediateModel?.visualScore}
                  />
                ) : (
                  // Use ModelViewer when not generating
                  <ModelViewer modelData={modelData} loading={rendering} />
                )}
              </div>
            </div>

            {/* Parameters Panel */}
            <div className="bg-white rounded-lg shadow p-4">
              <h2 className="text-lg font-semibold mb-4">Parameters</h2>

              {parameters.length > 0 ? (
                <ParameterPanel
                  parameters={parameters}
                  onChange={handleParameterChange}
                  disabled={rendering || status === 'streaming'}
                />
              ) : (
                <p className="text-gray-500 text-sm">
                  Generate a model to see adjustable parameters
                </p>
              )}

              {code && (
                <div className="mt-4 flex space-x-2">
                  <button
                    onClick={() => setShowCode(!showCode)}
                    className="text-sm text-blue-600 hover:text-blue-800"
                  >
                    {showCode ? 'Hide Code' : 'Show Code'}
                  </button>
                  {currentModelId && (
                    <button
                      onClick={() => setShowApproveDialog(true)}
                      className="text-sm text-green-600 hover:text-green-800"
                    >
                      Mark as Good Example
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Code Panel */}
        {showCode && code && (
          <div className="bg-white rounded-lg shadow mb-6">
            <CodePanel code={code} />
          </div>
        )}

        {/* Export buttons */}
        {renderFiles.length > 0 && (
          <div className="bg-white rounded-lg shadow p-4">
            <h3 className="text-sm font-medium text-gray-700 mb-3">Download Files</h3>
            <div className="flex space-x-4">
              {renderFiles.map((file) => (
                <button
                  key={file.filename}
                  onClick={() => handleExport(file)}
                  className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
                >
                  {file.filename}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Approve Example Dialog */}
        {showApproveDialog && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 w-full max-w-md">
              <h3 className="text-lg font-semibold mb-4">Mark as Good Example</h3>
              <p className="text-sm text-gray-600 mb-4">
                This will make your model available as a reference for future generations.
              </p>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Description
                  </label>
                  <textarea
                    value={approveDescription}
                    onChange={(e) => setApproveDescription(e.target.value)}
                    placeholder="Describe what this model is..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    rows={3}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={approveTags}
                    onChange={(e) => setApproveTags(e.target.value)}
                    placeholder="box, rounded, simple"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <button
                  onClick={() => setShowApproveDialog(false)}
                  className="px-4 py-2 text-gray-600 hover:text-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApproveExample}
                  disabled={!approveDescription.trim()}
                  className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50"
                >
                  Approve
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
