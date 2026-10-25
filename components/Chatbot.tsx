import type React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Bot, ShieldAlert, Cpu } from 'lucide-react';

export function Chatbot() {
  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <Card className="border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/20">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 dark:bg-amber-900/50 rounded-lg text-amber-700 dark:text-amber-400">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <CardTitle className="text-xl">AI Assistant Sandbox (Disabled in V1)</CardTitle>
              <CardDescription>
                Architectural Isolation & Deterministic Integrity Notice
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-relaxed text-muted-foreground">
          <div className="flex items-start gap-3 p-3 bg-background rounded-md border">
            <ShieldAlert className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
            <p>
              <strong>Security Hardening:</strong> Direct browser-based Gemini API calls have been removed from the client bundle to eliminate secret key exposure and ensure student records remain private.
            </p>
          </div>

          <div className="flex items-start gap-3 p-3 bg-background rounded-md border">
            <Cpu className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
            <p>
              <strong>Deterministic Calculation Guarantee:</strong> AttendWise mandates that all attendance metrics, threshold warnings, and absences are calculated deterministically via tested mathematical algorithms rather than probabilistic generative AI.
            </p>
          </div>

          <p>
            Timetable image extraction and OCR capabilities are scheduled for server-side evaluation in a future release following the core attendance, timetable reconciliation, and certificates milestones.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
