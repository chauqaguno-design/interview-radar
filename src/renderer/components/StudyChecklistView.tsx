import React from 'react';
import type { InterviewRecord, Platform, ProjectPolicy } from '../../shared/types';

const PLATFORM_LABELS: Record<Platform, string> = {
  nowcoder: '牛客',
  xiaohongshu: '小红书',
  manual: '手动录入',
};

interface StudyChecklistViewProps {
  record: InterviewRecord;
  projectPolicy: ProjectPolicy;
  onToggleQuestion: (questionKey: string) => void;
  onOpenExternalUrl: (url: string) => void;
}

export const StudyChecklistView: React.FC<StudyChecklistViewProps> = ({
  record,
  projectPolicy,
  onToggleQuestion,
  onOpenExternalUrl,
}) => {
  const { structured } = record;
  const checkedSet = new Set(record.checkedQuestions || []);
  const totalCheckable = record.baguCount + record.codingCount;
  const checkedCount = checkedSet.size;
  const deptPart = structured.department ? ` - ${structured.department}` : '';
  const platformLabel = PLATFORM_LABELS[record.platform];

  let qIndex = 0;

  return (
    <div className="md-prose">
      <h1>
        {structured.company}
        {deptPart} · {structured.role}（{structured.round} / {structured.category}）
      </h1>

      <blockquote>
        <p>
          <strong>来源</strong>：{platformLabel} ｜ <strong>方向</strong>：{structured.track}
          {structured.secondaryTracks.length > 0
            ? ` + ${structured.secondaryTracks.join(' / ')}`
            : ''}{' '}
          ｜ <strong>日期</strong>：{structured.publishDate} ｜ <strong>刷题进度</strong>：
          {checkedCount} / {totalCheckable} 题（{record.completionPercent}%）
          {record.projectCount > 0 && (
            <>
              {' '}
              ｜ <strong>项目题</strong>：
              {projectPolicy === 'fold'
                ? `已隔离 ${record.projectCount} 题（文末折叠）`
                : `已剔除 ${record.projectCount} 题`}
            </>
          )}
        </p>
        {record.sourceUrl && (
          <p>
            原文链接：
            <a
              href={record.sourceUrl}
              onClick={(e) => {
                e.preventDefault();
                onOpenExternalUrl(record.sourceUrl);
              }}
            >
              点击查看原帖
            </a>
          </p>
        )}
      </blockquote>

      <h2>一、核心八股（点击题目勾选已掌握，不生成答案）</h2>
      {structured.baguSections.length === 0 ? (
        <p style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
          本篇未提取到通用八股问题。
        </p>
      ) : (
        structured.baguSections.map((sec, secIdx) => {
          if (!sec.questions.length) return null;
          return (
            <div key={`${sec.domain}-${secIdx}`}>
              <h3>{sec.domain}</h3>
              <div className="checklist-group">
                {sec.questions.map((q, itemIdx) => {
                  qIndex += 1;
                  const key = `bagu:${secIdx}:${itemIdx}`;
                  const done = checkedSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`checklist-item ${done ? 'checked' : ''}`}
                      onClick={() => onToggleQuestion(key)}
                    >
                      <span className="checklist-box" aria-hidden="true">
                        {done && (
                          <svg
                            width="11"
                            height="11"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 8.5 6.5 12 13 4.5" />
                          </svg>
                        )}
                      </span>
                      <span className="checklist-num">{qIndex}.</span>
                      <span className="checklist-text">{q}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {(structured.algorithms.length > 0 || structured.scenarios.length > 0) && (
        <>
          <h2>二、手撕代码与场景设计</h2>
          {structured.algorithms.length > 0 && (
            <div>
              <h3>手撕代码 / 算法 / SQL</h3>
              <div className="checklist-group">
                {structured.algorithms.map((item, idx) => {
                  const key = `algo:${idx}`;
                  const done = checkedSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`checklist-item ${done ? 'checked' : ''}`}
                      onClick={() => onToggleQuestion(key)}
                    >
                      <span className="checklist-box" aria-hidden="true">
                        {done && (
                          <svg
                            width="11"
                            height="11"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 8.5 6.5 12 13 4.5" />
                          </svg>
                        )}
                      </span>
                      <span className="checklist-text">{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {structured.scenarios.length > 0 && (
            <div>
              <h3>场景与架构设计</h3>
              <div className="checklist-group">
                {structured.scenarios.map((item, idx) => {
                  const key = `scenario:${idx}`;
                  const done = checkedSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`checklist-item ${done ? 'checked' : ''}`}
                      onClick={() => onToggleQuestion(key)}
                    >
                      <span className="checklist-box" aria-hidden="true">
                        {done && (
                          <svg
                            width="11"
                            height="11"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M3 8.5 6.5 12 13 4.5" />
                          </svg>
                        )}
                      </span>
                      <span className="checklist-text">{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {structured.notes.length > 0 && (
        <>
          <h2>三、面试节奏与备注</h2>
          <ul>
            {structured.notes.map((n, idx) => (
              <li key={idx}>{n}</li>
            ))}
          </ul>
        </>
      )}

      {projectPolicy === 'fold' && structured.projectQuestions.length > 0 && (
        <>
          <hr />
          <details>
            <summary>
              原作者个人项目拷打（已隔离，共 {structured.projectQuestions.length} 题，点击展开）
            </summary>
            <ul>
              {structured.projectQuestions.map((pq, idx) => (
                <li key={idx}>{pq}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </div>
  );
};
