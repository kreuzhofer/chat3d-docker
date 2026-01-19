import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../api/client'
import type { Parameter, RenderFile } from '../api/types'
import ModelViewer from '../components/ModelViewer'
import ParameterPanel from '../components/ParameterPanel'
import CodePanel from '../components/CodePanel'

export default function StudioPage() {
  const { user, logout } = useAuth()
  const [prompt, setPrompt] = useState('')
  const [refinePrompt, setRefinePrompt] = useState('')
  const [code, setCode] = useState('')
  const [parameters, setParameters] = useState<Parameter[]>([])
  const [modelData, setModelData] = useState<string | null>(null)
  const [renderFiles, setRenderFiles] = useState<RenderFile[]>([])
  const [loading, setLoading] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [error, setError] = useState('')
  const [showCode, setShowCode] = useState(false)

  const handleGenerate = async () => {
    if (!prompt.trim()) return
    setLoading(true)
    setError('')

    try {
      const response = await api.generate(prompt)
      setCode(response.code)
      setParameters(response.parameters)
      await renderModel(response.code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed')
    } finally {
      setLoading(false)
    }
  }

  const handleRefine = async () => {
    if (!refinePrompt.trim() || !code) return
    setLoading(true)
    setError('')

    try {
      const response = await api.refine(code, refinePrompt)
      setCode(response.code)
      setParameters(response.parameters)
      setRefinePrompt('')
      await renderModel(response.code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refinement failed')
    } finally {
      setLoading(false)
    }
  }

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
    // Update the parameter in the list
    const updatedParams = parameters.map(p =>
      p.name === name ? { ...p, value } : p
    )
    setParameters(updatedParams)

    // Update the code with new parameter value
    const updatedCode = code.replace(
      new RegExp(`(${name}\\s*=\\s*)[\\d.]+`),
      `$1${value}`
    )
    setCode(updatedCode)

    // Re-render with updated code
    await renderModel(updatedCode)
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

      {/* Main content */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-6">
        {/* Prompt input */}
        <div className="bg-white rounded-lg shadow p-4 mb-6">
          <div className="flex space-x-4">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe what you want to create..."
              className="flex-1 px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
            />
            <button
              onClick={handleGenerate}
              disabled={loading || !prompt.trim()}
              className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Generating...' : 'Generate'}
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-6">
            {error}
          </div>
        )}

        {/* Viewport and Parameters */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* 3D Viewport */}
          <div className="lg:col-span-2 bg-white rounded-lg shadow overflow-hidden">
            <div className="h-96 lg:h-[500px]">
              <ModelViewer modelData={modelData} loading={rendering} />
            </div>
          </div>

          {/* Parameters Panel */}
          <div className="bg-white rounded-lg shadow p-4">
            <h2 className="text-lg font-semibold mb-4">Parameters</h2>

            {parameters.length > 0 ? (
              <ParameterPanel
                parameters={parameters}
                onChange={handleParameterChange}
                disabled={rendering}
              />
            ) : (
              <p className="text-gray-500 text-sm">
                Generate a model to see adjustable parameters
              </p>
            )}

            {code && (
              <>
                <div className="mt-6 pt-4 border-t">
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      placeholder="Add feature..."
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      onClick={handleRefine}
                      disabled={loading || !refinePrompt.trim()}
                      className="px-4 py-2 bg-gray-600 text-white rounded-md text-sm hover:bg-gray-700 disabled:opacity-50"
                    >
                      Refine
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => setShowCode(!showCode)}
                  className="mt-4 text-sm text-blue-600 hover:text-blue-800"
                >
                  {showCode ? 'Hide Code' : 'Show Code'}
                </button>
              </>
            )}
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
      </main>
    </div>
  )
}
