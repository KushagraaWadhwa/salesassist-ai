import type { AnswerResult, LibraryDocument } from '../types';

async function checkedJson<T>(response: Response): Promise<T> {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'SalesAssist request failed');
  return payload as T;
}

function authHeaders(token: string): HeadersInit {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function listDocuments(token: string): Promise<LibraryDocument[]> {
  const response = await fetch('/api/documents', { headers: authHeaders(token) });
  const payload = await checkedJson<{ documents: LibraryDocument[] }>(response);
  return payload.documents;
}

export async function uploadPdf(token: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch('/api/documents', {
    method: 'POST',
    headers: authHeaders(token),
    body,
  });
  return checkedJson<{ document_id: string; filename: string; pages: number; chunks: number }>(response);
}

export async function deleteDocument(token: string, documentId: string): Promise<void> {
  const response = await fetch(`/api/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await checkedJson<{ deleted: boolean }>(response);
}

export async function askLibrary(token: string, question: string): Promise<AnswerResult> {
  const response = await fetch('/api/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify({ question }),
  });
  return checkedJson<AnswerResult>(response);
}
