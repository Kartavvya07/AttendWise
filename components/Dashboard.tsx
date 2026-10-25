import { useState } from 'react';
import { useAttendance } from '@/lib/useAttendance';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertCircle, CheckCircle, AlertTriangle, CloudUpload, Sparkles } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from 'recharts';

export function Dashboard() {
  const { getSubjectStats, hasLocalDataToMigrate, migrateLocalDataToServer, isLoading } =
    useAttendance();
  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);

  const stats = getSubjectStats();

  const chartData = stats.map((s) => ({
    name: s.name,
    percentage: Number(s.percentage.toFixed(1)),
    status: s.status,
    threshold: s.targetPercentage || s.requiredThreshold || 75,
  }));

  const defaultThreshold = stats.length > 0 ? stats[0].targetPercentage || 75 : 75;

  const getColor = (status: string) => {
    if (status === 'safe') return '#22c55e'; // green-500
    if (status === 'warning') return '#eab308'; // yellow-500
    return '#ef4444'; // red-500
  };

  const handleMigration = async () => {
    setIsMigrating(true);
    setMigrationStatus(null);
    try {
      const result = await migrateLocalDataToServer();
      setMigrationStatus(result.message);
    } catch (err: any) {
      setMigrationStatus(err.message || 'Migration failed');
    } finally {
      setIsMigrating(false);
    }
  };

  return (
    <div className="space-y-8">
      {hasLocalDataToMigrate && (
        <Card className="border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg text-blue-600 dark:text-blue-400 shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-semibold text-sm">Offline Attendance Data Detected</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  You have un-synced attendance logs stored locally in your browser. Sync them to your
                  account to back them up securely in PostgreSQL.
                </p>
                {migrationStatus && (
                  <p className="text-xs font-medium text-blue-600 mt-1">{migrationStatus}</p>
                )}
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleMigration}
              disabled={isMigrating || isLoading}
              className="shrink-0 gap-1.5 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isMigrating ? 'Syncing...' : 'Sync to My Account'}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Attendance Overview</CardTitle>
            <Badge variant="outline" className="text-xs">
              Target: {defaultThreshold}% Threshold
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip
                  cursor={{ fill: 'transparent' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: 'none',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                />
                <ReferenceLine
                  y={defaultThreshold}
                  stroke="#ef4444"
                  strokeDasharray="3 3"
                  label={{
                    position: 'top',
                    value: `${defaultThreshold}% Required`,
                    fill: '#ef4444',
                    fontSize: 12,
                  }}
                />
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
        {stats.map((subject) => {
          const target = subject.targetPercentage || subject.requiredThreshold || 75;

          return (
            <Card key={subject.id} className="overflow-hidden">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-bold">{subject.name}</CardTitle>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{subject.type}</Badge>
                    {subject.confidence === 'estimated' && (
                      <Badge variant="secondary" className="text-[10px]">
                        Estimated
                      </Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-end justify-between mb-2">
                  <div className="text-3xl font-bold">{subject.percentage.toFixed(1)}%</div>
                  <div className="text-sm text-muted-foreground">
                    {subject.attended} / {subject.total} classes
                  </div>
                </div>

                <Progress
                  value={subject.percentage}
                  className="h-2 mb-4"
                  indicatorClassName={
                    subject.status === 'safe'
                      ? 'bg-green-500'
                      : subject.status === 'warning'
                      ? 'bg-yellow-500'
                      : 'bg-red-500'
                  }
                />

                <div className="flex flex-col gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    {subject.status === 'safe' && (
                      <>
                        <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                        <span className="text-green-600 font-medium">Safe</span>
                        <span className="text-muted-foreground ml-auto">
                          Can miss: {subject.canMiss}
                        </span>
                      </>
                    )}
                    {subject.status === 'warning' && (
                      <>
                        <AlertTriangle className="w-4 h-4 text-yellow-500 shrink-0" />
                        <span className="text-yellow-600 font-medium">Warning Buffer</span>
                        <span className="text-muted-foreground ml-auto">
                          {subject.canMiss > 0 ? `Can miss: ${subject.canMiss}` : `Need: ${subject.needed || 0}`}
                        </span>
                      </>
                    )}
                    {subject.status === 'danger' && (
                      <>
                        <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                        <span className="text-red-600 font-medium">Danger</span>
                        <span className="text-muted-foreground ml-auto">
                          {subject.needed !== null
                            ? `Need: ${subject.needed} to reach ${target}%`
                            : 'Unreachable'}
                        </span>
                      </>
                    )}
                  </div>

                  {subject.warnings && subject.warnings.length > 0 && (
                    <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2 rounded border border-amber-200 dark:border-amber-900 mt-1">
                      {subject.warnings[0]}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
