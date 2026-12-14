import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/lib/auth-context';
import {
  submitFeedback,
  updateFeedback,
  getDefaultTemplate,
  type FeedbackInput,
  type FeedbackRow,
} from './api';

const RECOMMENDATIONS = [
  { value: 'STRONG_YES', label: 'Strong Yes' },
  { value: 'YES', label: 'Yes' },
  { value: 'MAYBE', label: 'Maybe' },
  { value: 'NO', label: 'No' },
  { value: 'STRONG_NO', label: 'Strong No' },
] as const;

interface Props {
  slotId: string;
  existingFeedback?: FeedbackRow | null;
  open: boolean;
  onClose: () => void;
}

export function FeedbackFormDrawer({ slotId, existingFeedback, open, onClose }: Props) {
  const { accessToken } = useAuth();
  const qc = useQueryClient();

  const { data: templates } = useQuery({
    queryKey: ['feedback-templates', 'default'],
    queryFn: () => getDefaultTemplate(accessToken!),
    enabled: !!accessToken,
  });

  const template = templates?.[0];

  const [recommendation, setRecommendation] = useState<FeedbackInput['recommendation']>(
    (existingFeedback?.recommendation as FeedbackInput['recommendation']) ?? 'YES',
  );
  const [rating, setRating] = useState<number>(existingFeedback?.rating ?? 3);
  const [notes, setNotes] = useState(existingFeedback?.notes ?? '');
  const [criteria, setCriteria] = useState<Record<string, { score: number; comment?: string }>>(
    (existingFeedback?.criteria as Record<string, { score: number; comment?: string }>) ?? {},
  );

  const isEdit = !!existingFeedback;

  const isLocked = existingFeedback
    ? new Date() > new Date(new Date(existingFeedback.submittedAt).getTime() + 24 * 60 * 60_000)
    : false;

  const submitMutation = useMutation({
    mutationFn: (payload: FeedbackInput) =>
      isEdit
        ? updateFeedback(slotId, payload, accessToken!)
        : submitFeedback(slotId, payload, accessToken!),
    onSuccess: () => {
      toast.success(isEdit ? 'Feedback updated' : 'Feedback submitted');
      qc.invalidateQueries({ queryKey: ['interviewer-slots'] });
      onClose();
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  function handleSubmit() {
    if (isLocked) return;
    submitMutation.mutate({
      recommendation,
      rating,
      criteria,
      notes: notes || undefined,
      templateId: template?.id,
    });
  }

  function setCriterionScore(key: string, score: number) {
    setCriteria((prev) => ({ ...prev, [key]: { ...prev[key], score } }));
  }

  function setCriterionComment(key: string, comment: string) {
    setCriteria((prev) => ({ ...prev, [key]: { ...prev[key], comment } }));
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{isEdit ? 'Edit Feedback' : 'Submit Feedback'}</SheetTitle>
        </SheetHeader>

        {isLocked && (
          <p className="mt-4 text-sm text-destructive">
            Feedback is locked — 24-hour edit window has passed.
          </p>
        )}

        <div className="mt-6 space-y-6">
          <div className="space-y-2">
            <Label>Recommendation</Label>
            <Select
              value={recommendation}
              onValueChange={(v) => setRecommendation(v as FeedbackInput['recommendation'])}
              disabled={isLocked}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RECOMMENDATIONS.map((r) => (
                  <SelectItem key={r.value} value={r.value}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Overall Rating (1–5)</Label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  disabled={isLocked}
                  className={`h-9 w-9 rounded border text-sm font-medium transition-colors ${
                    rating === n
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {template && template.criteria.length > 0 && (
            <div className="space-y-4">
              <Label>Criteria</Label>
              {template.criteria.map((c) => (
                <div key={c.key} className="rounded border p-3 space-y-2">
                  <p className="text-sm font-medium">
                    {c.label}
                    {c.description && (
                      <span className="ml-1 text-xs text-muted-foreground">— {c.description}</span>
                    )}
                  </p>
                  <div className="flex gap-1">
                    {Array.from({ length: c.scale }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCriterionScore(c.key, n)}
                        disabled={isLocked}
                        className={`h-7 w-7 rounded border text-xs font-medium transition-colors ${
                          criteria[c.key]?.score === n
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border hover:bg-muted'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="Comment (optional)"
                    value={criteria[c.key]?.comment ?? ''}
                    onChange={(e) => setCriterionComment(c.key, e.target.value)}
                    disabled={isLocked}
                    className="w-full rounded border border-border bg-background px-3 py-1.5 text-sm"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional notes…"
              rows={3}
              disabled={isLocked}
            />
          </div>

          {!isLocked && (
            <Button
              className="w-full"
              onClick={handleSubmit}
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending ? 'Saving…' : isEdit ? 'Update Feedback' : 'Submit Feedback'}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
