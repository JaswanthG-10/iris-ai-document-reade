from typing import List
from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import NotFoundException, ValidationException
from app.models.document import DocumentChunk
from app.models.user import User
from app.repositories.chat_repository import ChatRepository
from app.repositories.document_repository import DocumentRepository
from app.schemas.chat import (
    ConversationCreate,
    ConversationResponse,
    MessageCreate,
    MessageResponse,
)
from app.services.answer_service import AnswerService
from app.services.retrieval_service import RetrievalService

router = APIRouter()


@router.post("/conversations", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
def create_conversation(
    conv_in: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Initializes a new RAG chat conversation thread."""
    return ChatRepository.create_conversation(db, current_user.id, conv_in.title)


@router.get("/conversations", response_model=List[ConversationResponse])
def list_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists all chat threads initiated by the authenticated user."""
    return ChatRepository.list_conversations(db, current_user.id)


@router.patch("/conversations/{conv_id}", response_model=ConversationResponse)
def rename_conversation(
    conv_in: ConversationCreate,
    conv_id: int = Path(..., ge=1, description="Conversation ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Modifies the display title of a conversation thread."""
    conv = ChatRepository.rename_conversation(db, conv_id, current_user.id, conv_in.title)
    if not conv:
        raise NotFoundException("Conversation not found or access denied")
    return conv


@router.delete("/conversations/{conv_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conv_id: int = Path(..., ge=1, description="Conversation ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deletes a conversation thread and all nested messages and sources."""
    success = ChatRepository.delete_conversation(db, conv_id, current_user.id)
    if not success:
        raise NotFoundException("Conversation not found or access denied")
    return


@router.get("/conversations/{conv_id}/messages", response_model=List[MessageResponse])
def list_messages(
    conv_id: int = Path(..., ge=1, description="Conversation ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves all dialogue logs and source citations sequentially inside an owned thread."""
    conv = ChatRepository.get_conversation(db, conv_id, current_user.id)
    if not conv:
        raise NotFoundException("Conversation not found or access denied")
    return ChatRepository.list_messages(db, conv_id)


@router.post("/conversations/{conv_id}/messages", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
def submit_question(
    msg_in: MessageCreate,
    conv_id: int = Path(..., ge=1, description="Conversation ID"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Submits a user query, validates ownership, executes RAG retrieval, and saves citations."""
    # 1. Strictly verify thread ownership
    conv = ChatRepository.get_conversation(db, conv_id, current_user.id)
    if not conv:
        raise NotFoundException("Conversation not found or access denied")

    # 2. Validate selected_document_ids belong to current_user and are Ready
    validated_doc_ids = None
    if msg_in.selected_document_ids:
        unique_doc_ids = list(dict.fromkeys(msg_in.selected_document_ids))
        if any(doc_id < 1 for doc_id in unique_doc_ids):
            raise ValidationException("Selected document IDs must be positive integers")

        owned_docs = DocumentRepository.get_by_ids(db, unique_doc_ids, current_user.id)
        if len(owned_docs) != len(unique_doc_ids):
            raise NotFoundException("One or more selected documents were not found or access was denied")

        not_ready = [d.display_name for d in owned_docs if d.status != "Ready"]
        if not_ready:
            raise ValidationException(
                f"Selected document(s) not ready for querying: {', '.join(not_ready)}"
            )
        validated_doc_ids = unique_doc_ids

    # 3. Persist user question in DB
    ChatRepository.create_message(db, conv_id, "user", msg_in.content)

    # 4. Retrieve context chunks
    retrieved_chunks = RetrievalService.retrieve_context(
        user_id=current_user.id,
        query=msg_in.content,
        selected_doc_ids=validated_doc_ids,
        top_k=5,
        similarity_threshold=0.15,
        db=db,
    )

    # 5. Generate grounded answer and extract citations
    answer_text, citations = AnswerService.generate_grounded_answer(
        msg_in.content, retrieved_chunks
    )

    # 6. Persist assistant reply
    model_name = settings.LLM_MODEL_NAME
    assistant_msg = ChatRepository.create_message(
        db=db,
        conv_id=conv_id,
        role="assistant",
        content=answer_text,
        model_name=model_name,
    )

    # 7. Resolve vector chunk IDs to SQL primary keys (scoped to current_user) and insert citations
    for cite in citations:
        chunk_db_id = None
        db_chunk = (
            db.query(DocumentChunk)
            .filter(
                DocumentChunk.vector_id == cite["chunk_id"],
                DocumentChunk.user_id == current_user.id,
            )
            .first()
        )
        if db_chunk:
            chunk_db_id = db_chunk.id

        ChatRepository.create_message_source(
            db=db,
            message_id=assistant_msg.id,
            document_id=cite["document_id"],
            chunk_id=chunk_db_id,
            page_number=cite["page_number"],
            relevance_score=cite["relevance_score"],
            supporting_excerpt=cite["supporting_excerpt"],
        )

    db.refresh(assistant_msg)
    return assistant_msg
