import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, CheckCircle, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';

export function Dashboard() {
  const { getSubjectStats } = useAttendance();
  const stats = getSubjectStats();

  const chartData = stats.map(s => ({
    name: s.name,
    percentage: Number(s.percentage.toFixed(1)),
    status: s.status
  }));

  const getColor = (status: string) => {
    if (status === 'safe') return '#22c55e'; // green-500
    if (status === 'risk') return '#eab308'; // yellow-500
    return '#ef4444'; // red-500
  };

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>Attendance Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip 
                  cursor={{fill: 'transparent'}}
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <ReferenceLine y={85} stroke="#ef4444" strokeDasharray="3 3" label={{ position: 'top', value: '85% Required', fill: '#ef4444', fontSize: 12 }} />
                <Bar dataKey="percentage" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={getColor(entry.status)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {stats.map((subject) => (
          <Card key={subject.id} className="overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg font-bold">{subject.name}</CardTitle>
                <Badge variant="outline">{subject.type}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-end justify-between mb-2">
                <div className="text-3xl font-bold">
                  {subject.percentage.toFixed(1)}%
                </div>
                <div className="text-sm text-muted-foreground">
                  {subject.attended} / {subject.total} classes
                </div>
              </div>
              
              <Progress 
                value={subject.percentage} 
                className="h-2 mb-4" 
                indicatorClassName={
                  subject.status === 'safe' ? 'bg-green-500' :
                  subject.status === 'risk' ? 'bg-yellow-500' : 'bg-red-500'
                }
              />

              <div className="flex items-center gap-2 text-sm">
                {subject.status === 'safe' && (
                  <>
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    <span className="text-green-600 font-medium">Safe</span>
                    <span className="text-muted-foreground ml-auto">
                      Can miss: {subject.canMiss}
                    </span>
                  </>
                )}
                {subject.status === 'risk' && (
                  <>
                    <AlertTriangle className="w-4 h-4 text-yellow-500" />
                    <span className="text-yellow-600 font-medium">Risk Zone</span>
                    <span className="text-muted-foreground ml-auto">
                      Need: {subject.needed} to reach 85%
                    </span>
                  </>
                )}
                {subject.status === 'danger' && (
                  <>
                    <AlertCircle className="w-4 h-4 text-red-500" />
                    <span className="text-red-600 font-medium">Danger</span>
                    <span className="text-muted-foreground ml-auto">
                      Need: {subject.needed} to reach 85%
                    </span>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
