import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

export function Settings() {
  const { subjects, updateSubjectBase, resetAllData } = useAttendance();
  const [isResetOpen, setIsResetOpen] = useState(false);

  const handleReset = () => {
    resetAllData();
    setIsResetOpen(false);
  };

  return (
    <div className="space-y-6">
      <Card className="border-red-200 dark:border-red-900">
        <CardHeader>
          <CardTitle className="text-red-600 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            Danger Zone
          </CardTitle>
          <CardDescription>
            Erase all attendance logs and reset all subject counts to zero. You can then manually enter your current attendance below.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
            <DialogTrigger render={<Button variant="destructive" />}>
              Reset All Data
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Are you absolutely sure?</DialogTitle>
                <DialogDescription>
                  This action cannot be undone. This will permanently delete all your daily attendance logs and reset your base attendance counts to zero.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsResetOpen(false)}>Cancel</Button>
                <Button variant="destructive" onClick={handleReset}>Yes, reset everything</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Manual Attendance Entry</CardTitle>
          <CardDescription>
            Sync your attendance with the college website. Enter the current attended and total classes for each subject.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {subjects.map(subject => (
              <div key={subject.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-lg">
                <div className="font-medium min-w-[150px]">{subject.name} <span className="text-xs text-muted-foreground ml-2">({subject.type})</span></div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground w-16">Attended:</label>
                    <Input 
                      type="number" 
                      min="0" 
                      className="w-20" 
                      value={subject.baseAttended} 
                      onChange={(e) => updateSubjectBase(subject.id, parseInt(e.target.value) || 0, subject.baseTotal)}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-sm text-muted-foreground w-12">Total:</label>
                    <Input 
                      type="number" 
                      min="0" 
                      className="w-20" 
                      value={subject.baseTotal} 
                      onChange={(e) => updateSubjectBase(subject.id, subject.baseAttended, parseInt(e.target.value) || 0)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
