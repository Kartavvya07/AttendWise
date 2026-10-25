import { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Bot, Send, User, Paperclip, X } from 'lucide-react';
import { useAttendance } from '@/lib/useAttendance';
import { format } from 'date-fns';

type Message = {
  role: 'user' | 'model';
  text: string;
  image?: string;
};

type HistoryItem = {
  role: 'user' | 'model';
  parts: any[];
};

const initializeSetupDeclaration: FunctionDeclaration = {
  name: 'initializeSetup',
  description: 'Initializes or overwrites the user\'s subjects and weekly timetable based on an uploaded image or user description. Call this when the user uploads a timetable.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      subjects: {
        type: Type.ARRAY,
        description: 'List of subjects to create.',
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            type: { type: Type.STRING, description: '"Theory" or "Lab"' },
            baseAttended: { type: Type.NUMBER },
            baseTotal: { type: Type.NUMBER }
          },
          required: ['name', 'type', 'baseAttended', 'baseTotal']
        }
      },
      timetable: {
        type: Type.ARRAY,
        description: 'Weekly class schedule.',
        items: {
          type: Type.OBJECT,
          properties: {
            day: { type: Type.NUMBER, description: '0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat' },
            subjectName: { type: Type.STRING, description: 'Must match a subject name from the subjects array' },
            startTime: { type: Type.STRING, description: 'HH:MM format (24h)' },
            endTime: { type: Type.STRING, description: 'HH:MM format (24h)' }
          },
          required: ['day', 'subjectName', 'startTime', 'endTime']
        }
      }
    },
    required: ['subjects', 'timetable']
  }
};

const updateAttendanceDeclaration: FunctionDeclaration = {
  name: 'updateAttendance',
  description: 'Updates the base attended and total classes for subjects. Call this when the user tells you their current attendance numbers or uploads a screenshot of their attendance portal.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      updates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            subjectName: { type: Type.STRING },
            attended: { type: Type.NUMBER },
            total: { type: Type.NUMBER }
          },
          required: ['subjectName', 'attended', 'total']
        }
      }
    },
    required: ['updates']
  }
};

const logSpecificAttendanceDeclaration: FunctionDeclaration = {
  name: 'logSpecificAttendance',
  description: 'Logs specific present/absent records for specific dates. Call this when the user tells you to mark them present/absent for a class today or on a specific date, or when they upload a picture of attendance records.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      logs: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            date: { type: Type.STRING, description: 'YYYY-MM-DD format. Use the current date if the user says "today".' },
            subjectName: { type: Type.STRING },
            status: { type: Type.STRING, description: '"Present", "Absent", or "Cancelled"' }
          },
          required: ['date', 'subjectName', 'status']
        }
      }
    },
    required: ['logs']
  }
};

const resetDataDeclaration: FunctionDeclaration = {
  name: 'resetData',
  description: 'Erases all attendance logs and resets all subject counts to zero. Call this ONLY if the user explicitly asks to erase, reset, or clear all their data.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      confirm: { type: Type.BOOLEAN, description: 'Must be true' }
    },
    required: ['confirm']
  }
};

export function Chatbot() {
  const { getSubjectStats, overwriteSetup, addOrUpdateSubject, logAttendance, resetAllData, subjects, timetable } = useAttendance();
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', text: "Hi! I'm your attendance assistant. You can upload a picture of your timetable to set up your classes, upload a screenshot of your attendance portal to update your numbers, or ask me anything about your attendance status!" }
  ]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [input, setInput] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setSelectedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !selectedImage) || isLoading) return;

    const userMsg = input.trim();
    const imageToSend = selectedImage;
    
    setInput('');
    setSelectedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setMessages(prev => [...prev, { role: 'user', text: userMsg, image: imageToSend || undefined }]);
    setIsLoading(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const newHistory = [...history];
      const userParts: any[] = [];
      
      if (imageToSend) {
        const base64Data = imageToSend.split(',')[1];
        const mimeType = imageToSend.split(';')[0].split(':')[1];
        userParts.push({ inlineData: { data: base64Data, mimeType } });
      }
      
      if (userMsg) {
        userParts.push({ text: userMsg });
      } else if (imageToSend) {
        userParts.push({ text: "Please process this image." });
      }

      newHistory.push({ role: 'user', parts: userParts });

      const stats = getSubjectStats();
      const statsContext = stats.length > 0 
        ? stats.map(s => `${s.name}: ${s.percentage.toFixed(1)}% (${s.attended}/${s.total}). Needed for 85%: ${s.needed}. Can miss: ${s.canMiss}. Status: ${s.status}.`).join('\n')
        : "No subjects configured yet.";

      const today = new Date();
      const dateString = format(today, 'yyyy-MM-dd');
      const dayOfWeek = today.getDay();

      const timetableContext = timetable.length > 0
        ? timetable.map(t => `Day ${t.day} (${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][t.day]}): ${subjects.find(s => s.id === t.subjectId)?.name} at ${t.startTime}`).join('\n')
        : "No timetable configured.";

      const config = {
        systemInstruction: `You are a helpful college attendance assistant. 
        Today's date is ${dateString} (Day of week: ${dayOfWeek}, where 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat).
        
        The user's current attendance stats are:
        ${statsContext}
        
        The user's weekly timetable is:
        ${timetableContext}
        
        Help the user manage their attendance. 
        - If they ask how many classes they can miss, refer to the "Can miss" stat.
        - If they ask how many to attend to reach 85%, refer to the "Needed for 85%" stat.
        - If they upload a timetable, use 'initializeSetup'. 
        - If they upload an attendance screenshot or tell you their base attendance numbers, use 'updateAttendance'. 
        - If they tell you they attended or missed a class today (or on a specific date), use 'logSpecificAttendance'. 
        - If they ask to reset or erase all data, use 'resetData'.
        Be concise, helpful, and encouraging.`,
        tools: [{ functionDeclarations: [initializeSetupDeclaration, updateAttendanceDeclaration, logSpecificAttendanceDeclaration, resetDataDeclaration] }],
      };

      let response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: newHistory.map(h => ({ role: h.role, parts: h.parts })),
        config
      });

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        newHistory.push({ role: 'model', parts: modelContent.parts });
      }

      if (response.functionCalls && response.functionCalls.length > 0) {
        const functionCall = response.functionCalls[0];
        let functionResponse: any = { success: true };

        if (functionCall.name === 'initializeSetup') {
          const args = functionCall.args as any;
          const newSubjects = args.subjects.map((s: any) => ({
            id: s.name.toLowerCase().replace(/[^a-z0-9]/g, '-'),
            name: s.name,
            type: s.type,
            baseAttended: s.baseAttended || 0,
            baseTotal: s.baseTotal || 0,
          }));
          
          const newTimetable = args.timetable.map((t: any, i: number) => {
            const subject = newSubjects.find((s: any) => s.name === t.subjectName);
            return {
              id: `schedule-${i}`,
              day: t.day,
              subjectId: subject ? subject.id : t.subjectName.toLowerCase().replace(/[^a-z0-9]/g, '-'),
              startTime: t.startTime,
              endTime: t.endTime,
            };
          });

          overwriteSetup(newSubjects, newTimetable);
          functionResponse = { message: "Successfully initialized subjects and timetable." };
        } else if (functionCall.name === 'updateAttendance') {
          const args = functionCall.args as any;
          let updatedCount = 0;
          args.updates.forEach((update: any) => {
            addOrUpdateSubject(update.subjectName, update.attended, update.total);
            updatedCount++;
          });
          functionResponse = { message: `Successfully updated ${updatedCount} subjects.` };
        } else if (functionCall.name === 'logSpecificAttendance') {
          const args = functionCall.args as any;
          let loggedCount = 0;
          args.logs.forEach((log: any) => {
            const subject = subjects.find(s => s.name.toLowerCase() === log.subjectName.toLowerCase());
            if (subject) {
              const date = new Date(log.date);
              if (!isNaN(date.getTime())) {
                const dayOfWeek = date.getDay();
                let schedule = timetable.find(t => t.subjectId === subject.id && t.day === dayOfWeek);
                if (!schedule) schedule = timetable.find(t => t.subjectId === subject.id);
                
                if (schedule) {
                  logAttendance(schedule.id, subject.id, log.status, date);
                  loggedCount++;
                }
              }
            }
          });
          functionResponse = { message: `Successfully logged ${loggedCount} attendance records.` };
        } else if (functionCall.name === 'resetData') {
          resetAllData();
          functionResponse = { message: "Successfully erased all data." };
        }

        newHistory.push({
          role: 'user',
          parts: [{
            functionResponse: {
              name: functionCall.name,
              response: functionResponse
            }
          }]
        });

        response = await ai.models.generateContent({
          model: 'gemini-3.1-pro-preview',
          contents: newHistory.map(h => ({ role: h.role, parts: h.parts })),
          config
        });

        const finalModelContent = response.candidates?.[0]?.content;
        if (finalModelContent) {
          newHistory.push({ role: 'model', parts: finalModelContent.parts });
        }
      }

      setHistory(newHistory);
      setMessages(prev => [...prev, { role: 'model', text: response.text || "Done!" }]);
      
    } catch (error) {
      console.error("Chat error:", error);
      setMessages(prev => [...prev, { role: 'model', text: "Sorry, I encountered an error. Please try again." }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="h-[600px] flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="w-5 h-5" />
          AI Assistant
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col overflow-hidden">
        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-4 pb-4">
            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'model' && <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><Bot className="w-4 h-4" /></div>}
                <div className={`flex flex-col gap-2 max-w-[80%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                  {msg.image && (
                    <img src={msg.image} alt="Uploaded" className="rounded-lg max-w-full h-auto max-h-48 object-contain" />
                  )}
                  {msg.text && (
                    <div className={`px-4 py-2 rounded-lg ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                      {msg.text}
                    </div>
                  )}
                </div>
                {msg.role === 'user' && <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center shrink-0"><User className="w-4 h-4 text-primary-foreground" /></div>}
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-3 justify-start">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><Bot className="w-4 h-4" /></div>
                <div className="px-4 py-2 rounded-lg bg-muted flex items-center gap-1">
                  <div className="w-2 h-2 bg-foreground/30 rounded-full animate-bounce" />
                  <div className="w-2 h-2 bg-foreground/30 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }} />
                  <div className="w-2 h-2 bg-foreground/30 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>
        
        {selectedImage && (
          <div className="mt-2 relative inline-block">
            <img src={selectedImage} alt="Preview" className="h-16 rounded border" />
            <button 
              onClick={() => setSelectedImage(null)}
              className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-0.5"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <form onSubmit={sendMessage} className="mt-4 flex gap-2">
          <input 
            type="file" 
            accept="image/*" 
            className="hidden" 
            ref={fileInputRef}
            onChange={handleImageUpload}
          />
          <Button 
            type="button" 
            variant="outline" 
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
          >
            <Paperclip className="w-4 h-4" />
          </Button>
          <Input 
            value={input} 
            onChange={e => setInput(e.target.value)} 
            placeholder="Ask about your attendance or upload a timetable..." 
            disabled={isLoading}
          />
          <Button type="submit" disabled={isLoading || (!input.trim() && !selectedImage)}>
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
